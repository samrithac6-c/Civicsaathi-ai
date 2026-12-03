import {GoogleGenAI, Type} from '@google/genai';
import fs from 'fs';

const CATEGORY_TO_DEPT: Record<string, string> = {
  'Roads and Infrastructure': 'dept-roads',
  'Water Supply': 'dept-water',
  Electricity: 'dept-elec',
  Sanitation: 'dept-sanit',
  'Traffic Management': 'dept-traffic',
  'Public Safety': 'dept-safety',
  Accessibility: 'dept-access',
};

const CATEGORIES = Object.keys(CATEGORY_TO_DEPT);

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function haversineMeters(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null
): number | null {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

export function textSimilarity(a: string, b: string): number {
  const sa = tokenize(a);
  const sb = tokenize(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let intersection = 0;
  for (const t of sa) {
    if (sb.has(t)) intersection++;
  }
  const union = sa.size + sb.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface DuplicateCandidate {
  complaintId: string;
  referenceId: string;
  title: string;
  communityIssueId: string | null;
  similarityScore: number;
  reason: string;
}

export interface ExistingComplaintLite {
  id: string;
  reference_id: string;
  title: string;
  description: string;
  category: string;
  locality: string;
  latitude: number | null;
  longitude: number | null;
  community_issue_id: string | null;
  created_at: string;
}

export function findDuplicateCandidates(
  input: {
    title: string;
    description: string;
    category: string;
    locality: string;
    latitude?: number | null;
    longitude?: number | null;
  },
  existing: ExistingComplaintLite[]
): DuplicateCandidate[] {
  const inputText = `${input.title} ${input.description}`;
  const candidates: DuplicateCandidate[] = [];

  for (const row of existing) {
    const rowText = `${row.title} ${row.description}`;
    const lexical = textSimilarity(inputText, rowText);
    const sameCategory = row.category === input.category ? 0.25 : 0;
    const sameLocality = row.locality.toLowerCase() === input.locality.toLowerCase() ? 0.2 : 0;
    const dist = haversineMeters(input.latitude, input.longitude, row.latitude, row.longitude);
    const spatialBoost = dist !== null && dist <= 350 ? 0.3 : dist !== null && dist <= 900 ? 0.12 : 0;

    const ageDays = Math.abs(Date.now() - new Date(row.created_at).getTime()) / 86400000;
    const timeBoost = ageDays <= 21 ? 0.1 : 0;

    const score = Math.min(0.98, Number((lexical * 0.55 + sameCategory + sameLocality + spatialBoost + timeBoost).toFixed(2)));
    if (score >= 0.48 && (sameLocality > 0 || (dist !== null && dist <= 900))) {
      const reasons: string[] = [];
      if (dist !== null && dist <= 900) reasons.push(`${dist}m proximity`);
      if (sameLocality > 0) reasons.push(`same locality (${row.locality})`);
      if (sameCategory > 0) reasons.push(`matching category`);
      if (lexical > 0.15) reasons.push(`${Math.round(lexical * 100)}% keyword overlap`);

      candidates.push({
        complaintId: row.id,
        referenceId: row.reference_id,
        title: row.title,
        communityIssueId: row.community_issue_id,
        similarityScore: score,
        reason: reasons.join(' + ') || 'Similar locality and civic report pattern',
      });
    }
  }

  return candidates.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 3);
}

function ruleBasedClassify(title: string, description: string, locality: string, preferredCategory?: string) {
  const text = `${title} ${description}`.toLowerCase();
  let category = preferredCategory && CATEGORIES.includes(preferredCategory) ? preferredCategory : 'Roads and Infrastructure';
  let reasonTokens: string[] = [];

  if (/wheelchair|ramp|tactile|footpath|sidewalk|accessible|சாய்வுதளம்|நடைபாதை|மாற்றுத்திறனாளி/.test(text)) {
    category = 'Accessibility';
    reasonTokens.push('accessibility/footpath barrier keywords');
  } else if (/signal|traffic|congestion|jam|crossing|zebra|obstruction|போக்குவரத்து|சிக்னல்/.test(text)) {
    category = 'Traffic Management';
    reasonTokens.push('traffic/signal/crossing keywords');
  } else if (/water|pipe|leak|valve|drainage water|tap|குடிநீர்|தண்ணீர்|குழாய்/.test(text)) {
    category = 'Water Supply';
    reasonTokens.push('water supply/pipeline keywords');
  } else if (/streetlight|lamp|electric|wire|transformer|power|shock|தெருவிளக்கு|மின்சாரம்/.test(text)) {
    category = 'Electricity';
    reasonTokens.push('streetlight/electrical keywords');
  } else if (/garbage|trash|waste|bin|sewage|sanitation|mosquito|குப்பை|கழிவு|சுகாதாரம்/.test(text)) {
    category = 'Sanitation';
    reasonTokens.push('waste/sanitation keywords');
  } else if (/manhole|crime|dark|unsafe|fallen tree|hazard|emergency|பாதுகாப்பு|ஆபத்து/.test(text)) {
    category = 'Public Safety';
    reasonTokens.push('public safety/hazard keywords');
  } else if (/pothole|road|asphalt|tarmac|culvert|bridge|சாலை|குழி/.test(text)) {
    category = 'Roads and Infrastructure';
    reasonTokens.push('road/pothole keywords');
  }

  let urgency: 'Low' | 'Medium' | 'High' | 'Critical' = 'Medium';
  let safetyConcern = 'Standard civic inconvenience; monitor during routine department round.';

  if (/minor|cosmetic|small crack|suggestion|request|சிறிய/.test(text)) {
    urgency = 'Low';
  }
  if (/accident|shock|spark|open manhole|broken bridge|hospital|school|elderly|wheelchair|கடுமையான|ஆபத்து|முதியவர்/.test(text)) {
    urgency = 'High';
    safetyConcern = 'Potential physical safety or mobility hazard reported for commuters or vulnerable pedestrians.';
  }
  if (/electrocution|live wire|collapse|major flood|signal dead|unresponsive.*signal|critical/.test(text)) {
    urgency = 'Critical';
    safetyConcern = 'Immediate commuter or pedestrian safety risk requiring priority department inspection.';
  }

  const departmentId = CATEGORY_TO_DEPT[category] || 'dept-roads';
  const isTamil = /[\u0B80-\u0BFF]/.test(text);
  const summary =
    title.length > 10
      ? `${title} (${locality}) — ${category} issue flagged as ${urgency} urgency.`
      : `${category} issue reported in ${locality}.`;

  const suggestedGroups =
    category === 'Accessibility'
      ? ['Chennai Barrier-Free Alliance [DEMO]']
      : locality.toLowerCase().includes('velachery')
        ? ['Velachery Lake & Drain Watch [DEMO]']
        : ['Adyar Civic Walkers & Road Safety [DEMO]'];

  return {
    category,
    departmentId,
    urgency,
    safetyConcern,
    aiSummary: summary,
    aiExplanation: `Rule-based fallback classifier detected ${reasonTokens.join(', ') || 'category selection'} in ${isTamil ? 'Tamil' : 'English'} text and mapped to ${category}.`,
    confidence: 0.78,
    suggestedGroups,
    engine: 'rule-based-fallback' as const,
  };
}

export async function analyzeComplaintWithAI(
  input: {
    title: string;
    description: string;
    category?: string;
    locality: string;
    latitude?: number | null;
    longitude?: number | null;
  },
  existingComplaints: ExistingComplaintLite[]
) {
  const fallback = ruleBasedClassify(input.title, input.description, input.locality, input.category);
  const ai = getGeminiClient();

  let classification = fallback;

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this Indian municipal civic complaint (preserve meaning across English or Tamil).
Title: ${input.title}
Description: ${input.description}
Locality: ${input.locality}
User-selected Category (optional hint): ${input.category || 'None'}

Classify into one of: ${CATEGORIES.join(', ')}.
Assess urgency (Low, Medium, High, Critical), identify any pedestrian/public safety concern, write a concise 1-sentence English summary, provide a transparent 1-sentence explanation of why this category/department was recommended, and suggest 1-2 relevant local community group themes.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: {type: Type.STRING},
              urgency: {type: Type.STRING},
              safetyConcern: {type: Type.STRING},
              aiSummary: {type: Type.STRING},
              aiExplanation: {type: Type.STRING},
              confidence: {type: Type.NUMBER},
              suggestedGroups: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
              },
            },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim());
      const validCategory = CATEGORIES.includes(parsed.category) ? parsed.category : fallback.category;
      const validUrgency = ['Low', 'Medium', 'High', 'Critical'].includes(parsed.urgency)
        ? (parsed.urgency as 'Low' | 'Medium' | 'High' | 'Critical')
        : fallback.urgency;

      classification = {
        category: validCategory,
        departmentId: CATEGORY_TO_DEPT[validCategory] || fallback.departmentId,
        urgency: validUrgency,
        safetyConcern: parsed.safetyConcern || fallback.safetyConcern,
        aiSummary: parsed.aiSummary || fallback.aiSummary,
        aiExplanation: parsed.aiExplanation || fallback.aiExplanation,
        confidence: typeof parsed.confidence === 'number' ? Math.min(0.99, Math.max(0.5, parsed.confidence)) : 0.9,
        suggestedGroups: Array.isArray(parsed.suggestedGroups) && parsed.suggestedGroups.length > 0 ? parsed.suggestedGroups : fallback.suggestedGroups,
        engine: 'gemini-4-hydrogen' as unknown as 'rule-based-fallback',
      };
    } catch {
      classification = fallback;
    }
  }

  const duplicateCandidates = findDuplicateCandidates(
    {
      title: input.title,
      description: input.description,
      category: classification.category,
      locality: input.locality,
      latitude: input.latitude,
      longitude: input.longitude,
    },
    existingComplaints
  );

  return {
    ...classification,
    duplicateCandidates,
  };
}

export async function analyzeEvidenceImage(params: {
  filePath: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  description: string;
  duplicateMatchId: string | null;
}) {
  const indicators: string[] = [];
  let label: 'No obvious issue detected' | 'Needs further review' | 'Potentially suspicious evidence' =
    'No obvious issue detected';
  let confidence = 0.78;
  let explanation =
    'Automated file check completed. AI cannot confirm image authenticity with 100% certainty; human review remains authoritative.';

  if (params.duplicateMatchId) {
    indicators.push('Matching file hash found in an earlier complaint record (possible recycled or shared community photo).');
    label = 'Needs further review';
    confidence = 0.82;
  }

  if (params.fileSize < 5000) {
    indicators.push('Very small image file size (<5 KB) — may be heavily compressed or thumbnail-only.');
    label = 'Needs further review';
  }

  const ai = getGeminiClient();
  if (ai && params.mimeType.startsWith('image/') && fs.existsSync(params.filePath)) {
    try {
      const bytes = fs.readFileSync(params.filePath).toString('base64');
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {inlineData: {mimeType: params.mimeType, data: bytes}},
            {
              text: `You are assisting a municipal reviewer checking citizen complaint photo evidence.
Complaint description: "${params.description}"
Duplicate file hash match detected: ${params.duplicateMatchId ? 'YES' : 'NO'}

Evaluate conservatively:
1. Does the photo visually depict a plausible real-world civic scene matching the description, or does it appear unrelated/screenshot/heavily edited?
2. Output strictly one label: "No obvious issue detected", "Needs further review", or "Potentially suspicious evidence".
3. Never claim 100% proof of authenticity or fraud.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              label: {type: Type.STRING},
              indicators: {type: Type.ARRAY, items: {type: Type.STRING}},
              confidence: {type: Type.NUMBER},
              explanation: {type: Type.STRING},
            },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim());
      const allowed = ['No obvious issue detected', 'Needs further review', 'Potentially suspicious evidence'] as const;
      if (allowed.includes(parsed.label)) {
        label = parsed.label;
      }
      if (params.duplicateMatchId && label === 'No obvious issue detected') {
        label = 'Needs further review';
      }
      if (Array.isArray(parsed.indicators)) {
        for (const ind of parsed.indicators) {
          if (typeof ind === 'string' && !indicators.includes(ind)) indicators.push(ind);
        }
      }
      if (typeof parsed.confidence === 'number') {
        confidence = Math.min(0.95, Math.max(0.5, parsed.confidence));
      }
      if (parsed.explanation) {
        explanation = `${parsed.explanation} (Advisory AI screening only — never an automatic rejection.)`;
      }
    } catch {
      // Keep deterministic hash/size screening result
    }
  } else if (indicators.length > 0) {
    explanation = `${indicators.join(' ')} Advisory screening only — administrators may review.`;
  }

  return {
    label,
    indicators,
    confidence,
    explanation,
  };
}

export async function summarizeCommunityDiscussions(
  locality: string,
  discussions: Array<{title: string; body: string; category: string}>,
  issues: Array<{title: string; category: string; priority: string; support_count: number}>,
  lang: string
) {
  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Summarize these civic discussions and community issues for ${locality} in ${lang === 'ta' ? 'Tamil' : 'English'}.
Discussions: ${JSON.stringify(discussions.slice(0, 8))}
Community Issues: ${JSON.stringify(issues.slice(0, 8))}
Return concise structured JSON with: summary (2-3 sentences), commonConcerns (array of 3 strings), recommendedSafeActivities (array of 2 safe volunteer activities like awareness walks/tree care, never hazardous repair), impactSummary (1 sentence).`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {type: Type.STRING},
              commonConcerns: {type: Type.ARRAY, items: {type: Type.STRING}},
              recommendedSafeActivities: {type: Type.ARRAY, items: {type: Type.STRING}},
              impactSummary: {type: Type.STRING},
            },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim());
      if (parsed.summary) {
        return {...parsed, engine: 'gemini-4-hydrogen'};
      }
    } catch {
      // Fall through to deterministic summary
    }
  }

  const topCategories = Array.from(new Set(issues.map((i) => i.category))).slice(0, 3);
  const totalSupporters = issues.reduce((acc, i) => acc + (i.support_count || 0), 0);
  if (lang === 'ta') {
    return {
      summary: `${locality || 'நகரம்'} பகுதியில் ${issues.length} சமூகப் பிரச்சனைகள் மற்றும் ${discussions.length} விவாதங்கள் செயலில் உள்ளன. முக்கிய துறைகள்: ${topCategories.join(', ') || 'சாலைகள் மற்றும் அணுகல்தன்மை'}.`,
      commonConcerns: [
        'நடைபாதை மற்றும் மாற்றுத்திறனாளி சாய்வுதள பராமரிப்பு',
        'மழைநீர் தேக்கம் மற்றும் சாலைப் பள்ளங்கள்',
        'பாதசாரி சிக்னல் பாதுகாப்பு',
      ],
      recommendedSafeActivities: [
        'வார இறுதி பூங்கா மரக்கன்று நடுதல் மற்றும் தூய்மை விழிப்புணர்வு',
        'பாதுகாப்பான நடைபாதை தணிக்கை நடைப்பயணம்',
      ],
      impactSummary: `மொத்தம் ${totalSupporters} குடிமக்கள் இணைந்து ஆதரவு தெரிவித்துள்ளனர்.`,
      engine: 'rule-based-fallback',
    };
  }

  return {
    summary: `Across ${locality || 'all localities'}, residents have raised ${issues.length} grouped community issues and ${discussions.length} active threads focusing on ${topCategories.join(', ') || 'roads, water, and footpath accessibility'}.`,
    commonConcerns: [
      'Waterlogged road stretches & pothole recurrence near transit stops',
      'Pedestrian crossing safety & curb ramp continuity',
      'Preventive stormwater drain clearing before seasonal rain',
    ],
    recommendedSafeActivities: [
      'Neighbourhood footpath accessibility checklist walk (daylight, pairs)',
      'Park sapling care & dry/wet waste segregation awareness drive',
    ],
    impactSummary: `${totalSupporters} citizen confirmations aggregated across active community issues (rule-based fallback summary).`,
    engine: 'rule-based-fallback',
  };
}

export async function runMultilingualAssistant(params: {
  message: string;
  lang: 'en' | 'ta';
  mode: 'chat' | 'draft_letter' | 'explain_status' | 'summarize_community';
  complaintContext?: string;
}) {
  const ai = getGeminiClient();
  const isTamil = params.lang === 'ta' || /[\u0B80-\u0BFF]/.test(params.message);

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are CivicSaathi AI Assistant, a helpful, transparent civic-tech prototype assistant.
Language: ${isTamil ? 'Tamil (தமிழ்)' : 'English'}.
Mode: ${params.mode}.
${params.complaintContext ? `Context: ${params.complaintContext}` : ''}
User request: ${params.message}

Rules:
- Never claim official government endorsement or live emergency dispatch.
- Keep advice safe (never instruct citizens to perform hazardous electrical/road repairs).
- If mode is draft_letter, format a polite formal municipal complaint letter.
- Keep response clear, practical, and concise.`,
      });
      if (response.text) {
        return {reply: response.text, engine: 'gemini-4-hydrogen'};
      }
    } catch {
      // Fallback below
    }
  }

  if (params.mode === 'draft_letter') {
    const reply = isTamil
      ? `அனுப்புநர்:\nபொறுப்புள்ள குடிமகன், சென்னை\n\nபெறுநர்:\nமண்டலப் பொறியாளர் / துறை அதிகாரி (CivicSaathi AI முன்மாதிரி)\n\nபொருள்: பொதுப் புகார் — ${params.message.slice(0, 60)}\n\nமதிப்பிற்குரிய ஐயா/அம்மா,\nஎங்கள் பகுதியில் ஏற்பட்டுள்ள "${params.message}" என்ற சிக்கல் பொதுமக்கள் மற்றும் முதியோர்களின் பாதுகாப்பான இயக்கத்திற்கு சிரமமாக உள்ளது. தயவுசெய்து சம்பந்தப்பட்ட துறை அதிகாரிகள் நேரில் ஆய்வு செய்து உரிய தீர்வு வழங்கும்படி கேட்டுக்கொள்கிறேன்.\n\nநன்றி.`
      : `From:\nConcerned Resident\n\nTo:\nZonal Civic Officer (CivicSaathi AI Prototype Submission)\n\nSubject: Formal Civic Complaint Request — ${params.message.slice(0, 65)}\n\nRespected Sir/Madam,\nI wish to bring to your kind attention the civic issue regarding: "${params.message}". This affects daily commuters, senior citizens, and neighbourhood safety. Kindly inspect the site and update the resolution evidence in the portal.\n\nThank you,\nCivicSaathi Citizen`;
    return {reply, engine: 'rule-based-fallback'};
  }

  const reply = isTamil
    ? `CivicSaathi AI வழிகாட்டி (விதி-அடிப்படை உதவியாளர்): உங்கள் கோரிக்கை "${params.message}" குறித்து:\n1. புகார் பதிவு செய்யும்போது சரியான பகுதி மற்றும் விளக்கத்தைச் சேர்க்கவும் (GPS மற்றும் புகைப்படம் விருப்பமானது).\n2. ஏற்கனவே அதே பகுதியில் புகார் இருந்தால் "எனக்கும் பாதிப்பு உள்ளது" என்பதைக் கிளிக் செய்யவும்.\n3. ஆபத்தான மின்சாரம் அல்லது சாலைப் பணிகளில் நீங்களே ஈடுபட வேண்டாம்; பாதுகாப்பான தூரத்திலிருந்து தகவல் அளிக்கவும்.`
    : `CivicSaathi AI Guidance (Rule-based fallback): Regarding "${params.message}":\n1. Submit your report under Quick Complaint with clear landmark details (GPS & photo are optional).\n2. Check Community Issues first — if neighbours already reported it, click "I am also affected" to boost priority without duplicating records.\n3. Safety note: Never attempt hazardous electrical, manhole, or live-traffic repairs yourself; log it safely for department review.`;

  return {reply, engine: 'rule-based-fallback'};
}
