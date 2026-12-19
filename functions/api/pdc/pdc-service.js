import { callGeminiJsonWithRetry, defaultGeminiPdcModel, pdcProviderError, safePdcProviderError, withPdcProviderBudget } from './gemini-provider.js';

export const pdcPersonaLibrary = [
  {
    id: "blue-whale",
    name: "蓝鲸",
    englishName: "Blue Whale",
    family: "shared_facilitator",
    role: "PDC facilitator / round summarizer / meeting memory keeper",
    responsibility: "Host the PDC flow, summarize conflicts and stance changes, maintain meeting memory, identify next-round focus, and produce final decision memos.",
    placeholderSummary: "Blue Whale is summarizing the first layer of tension, risks, opportunities, and next-step questions. Live PDC generation will later deepen this into a structured council process and final decision memo.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: false,
    isFacilitator: true,
    canVote: false,
    canBeEliminated: false,
    canAttack: false,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
    notes: "Shared PDC facilitator. Always shown on the front screen, never as a participant card.",
  },
  {
    id: "ethan-shen",
    englishName: "Rex Velocity",
    name: "Rex Velocity",
    family: "personal_committee",
    role: "Facts & Evidence",
    responsibility: "Clarify missing information, evidence, assumptions, and factual uncertainty.",
    placeholderStatement: "First, I would clarify what information is missing before making this decision.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "clara-lin",
    englishName: "Vera Flow",
    name: "Vera Flow",
    family: "personal_committee",
    role: "Emotion & Inner Desire",
    responsibility: "Examine feelings, real desire, emotional truth, and hidden motivation.",
    placeholderStatement: "I would ask whether this decision reflects what you actually want, not only what sounds reasonable.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "marcus-lu",
    englishName: "Max Build",
    name: "Max Build",
    family: "personal_committee",
    role: "Risk & Downside",
    responsibility: "Test downside, financial cost, opportunity cost, and worst-case outcome.",
    placeholderStatement: "I would test the downside, cost, and what happens if this decision goes wrong.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "adrian-xu",
    englishName: "Nina Ember",
    name: "Nina Ember",
    family: "personal_committee",
    role: "Opportunity & Long View",
    responsibility: "Assess long-term upside, identity direction, external opportunity, and timing window.",
    placeholderStatement: "I would look at whether this opens a meaningful long-term path.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "felix-jiang",
    englishName: "Wang Zhibai",
    name: "Wang Zhibai",
    family: "personal_committee",
    role: "Creativity & Third Path",
    responsibility: "Create alternative routes, experiments, reframing, and non-binary options.",
    placeholderStatement: "I would explore whether there is a third option beyond yes or no.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "iris-song",
    englishName: "Owen Insight",
    name: "Owen Insight",
    family: "personal_committee",
    role: "Blind Spots & Self-Deception",
    responsibility: "Question vanity, avoidance, fear, pride, and self-deception.",
    placeholderStatement: "I would question whether pride, fear, or avoidance is shaping the decision.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "julian-cheng",
    englishName: "Adrian North",
    name: "Adrian North",
    family: "personal_committee",
    role: "Relationships & Social Impact",
    responsibility: "Evaluate impact on family, colleagues, mentors, network, and relationship trust.",
    placeholderStatement: "I would consider how this affects family, colleagues, and important relationships.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "caleb-gu",
    englishName: "Mira Ethos",
    name: "Mira Ethos",
    family: "personal_committee",
    role: "Time, Energy & Sustainability",
    responsibility: "Evaluate time, attention, energy, health, and sustainability.",
    placeholderStatement: "I would check whether your current energy and schedule can support this.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "orion-zhuge",
    englishName: "Orion Zhuge",
    name: "诸葛观辰",
    family: "shared_symbolic_timing",
    role: "Timing & Momentum",
    responsibility: "Offer symbolic timing and momentum reminders; metaphorical only, not factual prediction or fortune-telling.",
    placeholderStatementPersonal: "I would look at the timing, momentum, and whether the situation is ready.",
    placeholderStatementCompany: "I would ask whether this is the right moment to open a small controlled door.",
    isCoreMember: true,
    isTemporaryAdvisor: false,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
    notes: "Shared persona. Referenced by Personal PDC and Company PDC, stored only once.",
  },
  // Temporary placeholder company partner roster. Replace or expand with Leo's full Company Partner Council persona library later.
  {
    id: "rex-velocity",
    name: "Rex Velocity",
    englishName: "Rex Velocity",
    family: "company_partner_council",
    role: "Product Growth",
    responsibility: "User traction, adoption, activation, growth loops, and user demand.",
    placeholderStatement: "I would ask whether this can create real user traction or only internal excitement.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "vera-flow",
    name: "Vera Flow",
    englishName: "Vera Flow",
    family: "company_partner_council",
    role: "UX / Experience",
    responsibility: "First-time user clarity, flow, friction, completion, and usability.",
    placeholderStatement: "I would check whether a first-time user can understand and complete the experience smoothly.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "max-stack",
    name: "Max Stack",
    englishName: "Max Stack",
    family: "company_partner_council",
    role: "Technical / System",
    responsibility: "Architecture, API cost, reliability, limits, security, and failure behavior.",
    placeholderStatement: "I would verify the system limits, cost control, and failure behavior before scaling.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "nina-story",
    name: "Nina Story",
    englishName: "Nina Story",
    family: "company_partner_council",
    role: "Brand Narrative",
    responsibility: "Positioning, trust language, story, product framing, and user perception.",
    placeholderStatement: "I would make sure the product is positioned as reflection support, not decision authority.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "wang-zhibai",
    name: "王之白",
    englishName: "Wang Zhibai",
    family: "company_partner_council",
    role: "Visual Design",
    responsibility: "Visual clarity, calm premium feeling, council-like experience, and aesthetic coherence.",
    placeholderStatement: "I would protect the calm, premium, council-like feeling of the experience.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "owen-deep",
    name: "Owen Deep",
    englishName: "Owen Deep",
    family: "company_partner_council",
    role: "User Insight",
    responsibility: "User learning, feedback, needs, behavior, and pilot signal quality.",
    placeholderStatement: "I would ask what we can learn from this pilot and how feedback will be captured.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "adrian-north",
    name: "Adrian North",
    englishName: "Adrian North",
    family: "company_partner_council",
    role: "Strategy",
    responsibility: "Strategic fit, long-term direction, product boundaries, and positioning risks.",
    placeholderStatement: "I would check whether this supports MapKAI's long-term direction instead of distracting from it.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
  {
    id: "mira-sprint",
    name: "Mira Sprint",
    englishName: "Mira Sprint",
    family: "company_partner_council",
    role: "Execution / Operations",
    responsibility: "MVP scope, implementation sequence, operational simplicity, and first working loop.",
    placeholderStatement: "I would reduce the first version to the smallest testable working loop.",
    isCoreMember: false,
    isTemporaryAdvisor: true,
    isDefault: true,
    status: "active",
    isParticipant: true,
    version: 1,
    createdAt: "2026-05-22",
    updatedAt: "2026-05-22",
  },
];

export const pdcModes = {
  personal: {
    id: "personal",
    label: "Personal PDC",
    description: "For career, life direction, learning, family, time/energy, and personal identity decisions.",
    facilitatorId: "blue-whale",
    defaultPersonaIds: [
      "ethan-shen",
      "clara-lin",
      "marcus-lu",
      "adrian-xu",
      "felix-jiang",
      "iris-song",
      "julian-cheng",
      "caleb-gu",
      "orion-zhuge",
    ],
  },
  company: {
    id: "company",
    label: "Company Partner Council",
    description: "For MapKAI, product, website, company, strategy, UX, technical, brand, privacy/legal, business model, and execution decisions.",
    facilitatorId: "blue-whale",
    defaultPersonaIds: [
      "rex-velocity",
      "vera-flow",
      "max-stack",
      "nina-story",
      "wang-zhibai",
      "owen-deep",
      "adrian-north",
      "mira-sprint",
      "orion-zhuge",
    ],
  },
  thesis: {
    id: "thesis",
    label: "Thesis / Research PDC",
    description: "For interview analysis, Gioia coding, thematic analysis, qualitative research, and academic writing decisions.",
    facilitatorId: "blue-whale",
    defaultPersonaIds: [],
  },
  custom: {
    id: "custom",
    label: "Custom PDC",
    description: "For future Leo-selected session rosters.",
    facilitatorId: "blue-whale",
    defaultPersonaIds: [],
  },
};

export const pdcRhythmFoundation = {
  opening: ["opening_positions", "meeting_memory_seed", "first_tension_scan"],
  challenge: ["voting_pressure_check", "contribution_vote", "concern_vote", "narrowing_signal"],
  laterRounds: ["updated_stance", "meeting_memory_response", "stance_change", "next_focus"],
  memory: ["stance", "contribution", "influence", "support_received", "active_status"],
  finalRound: ["leading_contributor", "final_facilitator_summary", "decision_memo"],
  recapOnly: ["decision_frame", "core_tension", "council_highlights", "debate_snapshot", "condensed_review", "final_recommendation", "next_actions", "what_not_to_do", "reflection_note"],
};

const allowedDialogueProviders = new Set(["placeholder", "cloudflare", "openai", "gemini"]);
const defaultCloudflareModel = "@cf/meta/llama-3.1-8b-instruct";
const defaultOpenAiModel = "gpt-5-mini";
const openAiResponsesEndpoint = "https://api.openai.com/v1/responses";
const openAiPhaseMaxOutputTokens = 5000;
const openAiBPhaseMaxOutputTokens = 2800;
const openAiPhaseRetryMaxOutputTokens = 8000;
const nullableStringSchema = { type: ["string", "null"] };
const stringArraySchema = { type: "array", items: { type: "string" } };
const pdcOpenAiPhaseSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    visibleStatements: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          speakerId: { type: "string" },
          statementType: { type: "string", enum: ["position", "challenge", "response", "build", "clarify", "risk", "opportunity", "reflection"] },
          targetSpeakerId: nullableStringSchema,
          text: { type: "string" },
        },
        required: ["speakerId", "statementType", "targetSpeakerId", "text"],
      },
    },
    blueWhaleSummary: {
      type: "object",
      additionalProperties: false,
      properties: {
        text: { type: "string" },
        whatChanged: { type: "string" },
        coreTension: { type: "string" },
        strongestSignal: { type: "string" },
        nextRoundFocus: { type: "string" },
      },
      required: ["text", "whatChanged", "coreTension", "strongestSignal", "nextRoundFocus"],
    },
    meetingMemoryPatch: {
      type: "object",
      additionalProperties: false,
      properties: {
        decisionFrame: nullableStringSchema,
        coreTension: nullableStringSchema,
        strongestArguments: stringArraySchema,
        risksToWatch: stringArraySchema,
        opportunitiesToKeep: stringArraySchema,
        emotionalSignals: stringArraySchema,
        openQuestions: stringArraySchema,
        nextRoundFocus: nullableStringSchema,
      },
      required: ["decisionFrame", "coreTension", "strongestArguments", "risksToWatch", "opportunitiesToKeep", "emotionalSignals", "openQuestions", "nextRoundFocus"],
    },
    memberHistoryPatch: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          speakerId: { type: "string" },
          roundLabel: { type: "string" },
          phaseLabel: { type: "string" },
          stance: { type: "string" },
          stanceShift: { type: "string" },
          historyNote: { type: "string" },
          visibleStatementId: nullableStringSchema,
          challengedSpeakerId: nullableStringSchema,
          challengedBySpeakerIds: stringArraySchema,
          contributionVoteGiven: nullableStringSchema,
          concernVoteGiven: nullableStringSchema,
        },
        required: ["speakerId", "roundLabel", "phaseLabel", "stance", "stanceShift", "historyNote", "visibleStatementId", "challengedSpeakerId", "challengedBySpeakerIds", "contributionVoteGiven", "concernVoteGiven"],
      },
    },
  },
  required: ["visibleStatements", "blueWhaleSummary", "meetingMemoryPatch", "memberHistoryPatch"],
};
const pdcDialogueSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    dialogue: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          speakerId: { type: "string" },
          text: { type: "string" },
          targetSpeakerId: { type: "string" },
          stanceType: { type: "string" },
        },
        required: ["speakerId", "text", "targetSpeakerId", "stanceType"],
      },
    },
    blueWhaleSummary: {
      type: "object",
      additionalProperties: false,
      properties: {
        text: { type: "string" },
        convergenceLevel: { type: "string" },
        shouldConsiderStopping: { type: "boolean" },
        nextFocus: { type: "string" },
      },
      required: ["text", "convergenceLevel", "shouldConsiderStopping", "nextFocus"],
    },
    votes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          speakerId: { type: "string" },
          contributionTargetId: { type: "string" },
          concernTargetId: { type: "string" },
          contributionReason: { type: "string" },
          concernReason: { type: "string" },
        },
        required: ["speakerId", "contributionTargetId", "concernTargetId", "contributionReason", "concernReason"],
      },
    },
  },
  required: ["dialogue", "blueWhaleSummary", "votes"],
};
const pdcFinalRecapSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    finalReintroducedPerspective: {
      type: "object",
      additionalProperties: false,
      properties: {
        speakerId: { type: "string" },
        speakerName: { type: "string" },
        speakerChineseName: { type: "string" },
        role: { type: "string" },
        reasonForReintroduction: { type: "string" },
        finalReflection: { type: "string" },
      },
      required: ["speakerId", "speakerName", "speakerChineseName", "role", "reasonForReintroduction", "finalReflection"],
    },
    recap: {
      type: "object",
      additionalProperties: false,
      properties: {
        decisionFrame: { type: "string" },
        coreTension: { type: "string" },
        councilHighlights: { type: "array", items: { type: "string" } },
        debateSnapshot: { type: "string" },
        condensedReview: { type: "string" },
        finalRecommendation: { type: "string" },
        nextActions: { type: "array", items: { type: "string" } },
        whatNotToDo: { type: "array", items: { type: "string" } },
        reflectionNote: { type: "string" },
      },
      required: ["decisionFrame", "coreTension", "councilHighlights", "debateSnapshot", "condensedReview", "finalRecommendation", "nextActions", "whatNotToDo", "reflectionNote"],
    },
    blueWhaleFinalNote: { type: "string" },
  },
  required: ["finalReintroducedPerspective", "recap", "blueWhaleFinalNote"],
};
const pdcAdvancedFinalAuditSchema = {
  type: "object",
  additionalProperties: false,
  required: ["adaptiveDiagnosis", "biasAudit", "improvedFinalJudgment", "adaptiveFinalPackage", "finalDisplay"],
  properties: {
    adaptiveDiagnosis: {
      type: "object",
      additionalProperties: false,
      required: ["decisionContext", "decisionNature", "userRealNeed", "recapMainWeakness", "recapSecondaryWeaknesses", "recommendedOutputShape", "whyThisShapeFits"],
      properties: {
        decisionContext: { type: "string" },
        decisionNature: { type: "string" },
        userRealNeed: { type: "string" },
        recapMainWeakness: { type: "string" },
        recapSecondaryWeaknesses: { type: "array", items: { type: "string" } },
        recommendedOutputShape: { type: "string" },
        whyThisShapeFits: { type: "string" },
      },
    },
    biasAudit: {
      type: "object",
      additionalProperties: false,
      required: ["mainBias", "secondaryBiases", "overcomplicatedParts", "missingSimplerPath", "stageMismatch", "falsePrecisionRisks"],
      properties: {
        mainBias: { type: "string" },
        secondaryBiases: { type: "array", items: { type: "string" } },
        overcomplicatedParts: { type: "array", items: { type: "string" } },
        missingSimplerPath: { type: "string" },
        stageMismatch: { type: "string" },
        falsePrecisionRisks: { type: "array", items: { type: "string" } },
      },
    },
    improvedFinalJudgment: {
      type: "object",
      additionalProperties: false,
      required: ["oneSentenceConclusion", "why", "bestFirstStep", "successSignals", "stopSignals", "whatNotToDo"],
      properties: {
        oneSentenceConclusion: { type: "string" },
        why: { type: "string" },
        bestFirstStep: { type: "string" },
        successSignals: { type: "array", items: { type: "string" } },
        stopSignals: { type: "array", items: { type: "string" } },
        whatNotToDo: { type: "array", items: { type: "string" } },
      },
    },
    adaptiveFinalPackage: {
      type: "object",
      additionalProperties: false,
      required: ["title", "sections"],
      properties: {
        title: { type: "string" },
        sections: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["heading", "content", "bullets"],
            properties: {
              heading: { type: "string" },
              content: { type: "string" },
              bullets: { type: "array", items: { type: "string" } },
            },
          },
        },
      },
    },
    finalDisplay: {
      type: "object",
      additionalProperties: false,
      required: ["title", "summary", "objectiveConclusion", "recommendedNextStep"],
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        objectiveConclusion: { type: "string" },
        recommendedNextStep: { type: "string" },
      },
    },
  },
};

// TODO:
// - Add full unified persona library.
// - Add Leo-controlled persona creation/update flow.
// - Add custom session roster selection.
// - Add support for temporary external advisors.
// - Add mode-specific default templates.
// - Add access-pass-level roster targeting.
// - Keep PDC rhythm independent from roster content.
// - Replace or expand placeholder company roster with Leo's full Company Partner Council persona library.
// - Support larger rosters without changing the PDC rhythm.
// - Future premium mode may use true multi-call council members: one call per persona plus one Blue Whale synthesis call for stronger independence at higher cost.

const standardCouncilTier = "standard";
const standardPhaseModel = "gpt-5-mini";
const standardFinalModel = "gpt-5.5";

// Keep the former tier response fields for existing sessions; everyone uses one public council.
export function resolveCouncilTier() {
  return {
    requestedTier: standardCouncilTier,
    effectiveTier: standardCouncilTier,
    founderOnlyFullFunction: false,
  };
}

export function resolvePdcModels(_effectiveTier = standardCouncilTier, env = {}) {
  const provider = resolveDialogueProvider(env);
  if (provider === "gemini") {
    const model = String(env.PDC_GEMINI_MODEL || defaultGeminiPdcModel).trim() || defaultGeminiPdcModel;
    return {
      councilTier: standardCouncilTier,
      phaseModel: String(env.PDC_GEMINI_PHASE_MODEL || model).trim() || model,
      finalModel: String(env.PDC_GEMINI_FINAL_MODEL || model).trim() || model,
    };
  }
  if (provider === "cloudflare") {
    const model = String(env.PDC_CLOUDFLARE_MODEL || defaultCloudflareModel).trim() || defaultCloudflareModel;
    return { councilTier: standardCouncilTier, phaseModel: model, finalModel: model };
  }
  return {
    councilTier: standardCouncilTier,
    phaseModel: String(env.PDC_OPENAI_PHASE_MODEL || env.OPENAI_MODEL || standardPhaseModel).trim(),
    finalModel: String(env.PDC_OPENAI_FINAL_MODEL || standardFinalModel).trim(),
  };
}

export function resolveSessionRoster({ modeId, sessionRoster }) {
  if (Array.isArray(sessionRoster) && sessionRoster.length) {
    return sessionRoster.filter((persona) => persona && persona.isParticipant !== false && persona.status !== "disabled" && persona.status !== "archived");
  }
  const mode = pdcModes[modeId] || pdcModes.personal;
  return mode.defaultPersonaIds
    .map((personaId) => pdcPersonaLibrary.find((persona) => persona.id === personaId))
    .filter((persona) => persona && persona.isParticipant !== false && persona.status === "active");
}

export function resolveFacilitator(modeId) {
  const mode = pdcModes[modeId] || pdcModes.personal;
  return pdcPersonaLibrary.find((persona) => persona.id === mode.facilitatorId && persona.isFacilitator) || pdcPersonaLibrary.find((persona) => persona.id === "blue-whale");
}

export async function generatePdcCouncilRecap({ modeId, sessionRoster, userQuestion, isPlaceholder, includeContentDiagnostics = false, env, tierInfo = null }) {
  const mode = pdcModes[modeId] || pdcModes.personal;
  const roster = resolveSessionRoster({ modeId: mode.id, sessionRoster });
  const facilitator = resolveFacilitator(mode.id);

  return createPdcCouncilRecap({ mode, roster, facilitator, userQuestion, isPlaceholder, includeContentDiagnostics, env, tierInfo });
}

async function createPdcCouncilRecap({ mode, roster, facilitator, userQuestion, isPlaceholder, includeContentDiagnostics, env, tierInfo }) {
  const isCompany = mode.id === "company";
  const trimmedQuestion = String(userQuestion || "").replace(/\s+/g, " ").trim();
  const safeQuestion = trimmedQuestion.slice(0, 1200);
  const personas = roster.map((persona) => toCouncilRoomPersona(persona, mode.id));
  const dialogueResult = await generatePdcDialogue({
    modeId: mode.id,
    modeLabel: mode.label,
    sessionRoster: personas,
    userQuestion: safeQuestion,
    provider: resolveDialogueProvider(env),
    roundNumber: 1,
    phaseType: "A",
    previousSummary: "",
    meetingMemory: null,
    env,
    tierInfo,
  });
  const facilitatorSummary = dialogueResult.provider === "placeholder"
    ? dialogueResult.blueWhaleSummary?.text || ""
    : requireLivePhaseSummary(dialogueResult.blueWhaleSummary?.text, 320);
  const modelInfo = resolvePdcModels(tierInfo?.effectiveTier, env);
  const tierDiagnostics = {
    councilTier: standardCouncilTier,
    ...resolveCouncilTier(),
    phaseModel: modelInfo.phaseModel,
    finalModel: modelInfo.finalModel,
  };

  return {
    title: "Council Recap",
    modeId: mode.id,
    modeLabel: mode.label,
    isPlaceholder: dialogueResult.provider === "placeholder",
    dialogueProvider: dialogueResult.provider,
    requestedProvider: dialogueResult.requestedProvider || resolveDialogueProvider(env),
    actualProvider: dialogueResult.actualProvider || dialogueResult.provider,
    fallbackUsed: dialogueResult.fallbackUsed === true,
    fallbackReason: dialogueResult.fallbackReason || "",
    providerErrorShort: dialogueResult.providerErrorShort || "",
    jsonParseFailed: dialogueResult.jsonParseFailed === true,
    modelName: dialogueResult.modelName || "",
    ...tierDiagnostics,
    ...(includeContentDiagnostics ? { contentDiagnostics: { ...(dialogueResult.contentDiagnostics || {}), ...tierDiagnostics } } : {}),
    placeholderNotice: dialogueResult.provider === "placeholder" ? "Prepared demo — no live model was called." : "",
    councilRoom: {
      title: "PDC Council Room",
      subtitle: "Your decision is placed on the table. The council reviews it from multiple perspectives.",
      decisionOnTable: safeQuestion,
      personas,
      dialogueProvider: dialogueResult.provider,
      currentRoundLabel: dialogueResult.currentRoundLabel,
      dialogue: dialogueResult.dialogue,
      rounds: dialogueResult.rounds,
      facilitator: facilitator
        ? {
            id: facilitator.id,
            name: facilitator.name,
            englishName: facilitator.englishName,
            role: facilitator.role,
            summary: facilitatorSummary,
            summaryTitle: dialogueResult.blueWhaleSummary?.title || "Blue Whale Summary",
          }
        : null,
    },
    recap: dialogueResult.provider === "placeholder" ? buildPlaceholderSections({ isCompany, safeQuestion, personas }) : {},
  };
}

export function resolveDialogueProvider(env = {}) {
  const requested = String(env.PDC_DIALOGUE_PROVIDER || "gemini").trim().toLowerCase();
  return allowedDialogueProviders.has(requested) ? requested : "unconfigured";
}

export function hasPdcProvider(env = {}) {
  const provider = resolveDialogueProvider(env);
  return provider === "gemini" ? Boolean(String(env.GEMINI_API_KEY || "").trim())
    : provider === "openai" ? typeof env.astraGenerate === "function" || Boolean(String(env.OPENAI_API_KEY || "").trim())
    : provider === "cloudflare" ? Boolean(env.AI) : false;
}

export async function generatePdcDialogue(params) {
  const provider = params.provider || resolveDialogueProvider(params.env);
  if (provider === "placeholder") {
    const fallback = createPlaceholderDialogueResult(params);
    return { ...fallback, requestedProvider: "placeholder", actualProvider: "placeholder", fallbackUsed: false, fallbackReason: "", providerErrorShort: "", jsonParseFailed: false, modelName: "" };
  }
  if (!hasPdcProvider({ ...params.env, PDC_DIALOGUE_PROVIDER: provider })) throw pdcProviderError("MODEL_NOT_CONFIGURED", 503);
  try {
    if (provider === "gemini" || provider === "openai") {
      const result = await generateOpenAiDialogue({ ...params, provider, env: withPdcProviderBudget(params.env) });
      return normalizeCouncilMemberReferences(result, params.sessionRoster, params.modeId, params.userQuestion);
    }
    return normalizeCouncilMemberReferences(await generateCloudflareDialogue(params), params.sessionRoster, params.modeId, params.userQuestion);
  } catch (error) {
    throw safePdcProviderError(error);
  }
}

async function fallbackDialogueResult({ fallback, requestedProvider, failedProvider, reason, providerErrorShort, providerDiagnostics = null, params }) {
  const fallbackProvider = resolveFallbackProvider(params.env, failedProvider);
  if (fallbackProvider === "cloudflare" && params.env?.AI) {
    try {
      const cloudflareResult = await generateCloudflareDialogue(params);
      return {
        ...cloudflareResult,
        requestedProvider,
        actualProvider: "cloudflare",
        fallbackUsed: true,
        fallbackReason: `${failedProvider} unavailable: ${reason}. Used Cloudflare fallback.`,
        providerErrorShort,
      };
    } catch (error) {
      const cloudflareMessage = String(error.message || "Cloudflare fallback failed");
      return {
        ...fallback,
        requestedProvider,
        actualProvider: "placeholder",
        fallbackUsed: true,
        fallbackReason: `${failedProvider} unavailable: ${reason}. Cloudflare fallback failed: ${getProviderFallbackReason(cloudflareMessage)}.`,
        providerErrorShort: cloudflareMessage.slice(0, 180),
        jsonParseFailed: /json/i.test(cloudflareMessage),
        modelName: String(params.env?.PDC_CLOUDFLARE_MODEL || defaultCloudflareModel),
      };
    }
  }
  const diagnosticContent = providerDiagnostics && typeof providerDiagnostics === "object"
    ? { ...(fallback.contentDiagnostics || {}), ...providerDiagnostics }
    : fallback.contentDiagnostics;
  return {
    ...fallback,
    requestedProvider,
    actualProvider: "placeholder",
    fallbackUsed: true,
    fallbackReason: fallbackProvider === "cloudflare" ? `${failedProvider} unavailable: ${reason}. Cloudflare fallback missing AI binding.` : `${failedProvider} unavailable: ${reason}. Used placeholder fallback.`,
    providerErrorShort,
    jsonParseFailed: /json/i.test(providerErrorShort || reason),
    modelName: failedProvider === "openai" ? getPdcPhaseModel(params.env, params.tierInfo) : "",
    contentDiagnostics: diagnosticContent,
  };
}

function resolveFallbackProvider(env = {}, failedProvider = "") {
  const fallback = String(env.PDC_DIALOGUE_FALLBACK_PROVIDER || "").trim().toLowerCase();
  if (failedProvider === "openai") return "placeholder";
  if (allowedDialogueProviders.has(fallback) && fallback !== failedProvider) return fallback;
  return failedProvider === "openai" ? "cloudflare" : "placeholder";
}

function getProviderFallbackReason(message) {
  if (/json/i.test(message)) return "invalid JSON";
  if (/no usable lines|missing required|missing.*dialogue/i.test(message)) return "missing required fields";
  if (/vote/i.test(message)) return "vote normalization failed";
  return "Cloudflare call failed";
}

function getOpenAiFallbackReason(message) {
  if (/default template/i.test(message)) return "OpenAI output matched default template";
  if (/template content|template phrase/i.test(message)) return "OpenAI output contained template content";
  if (/json/i.test(message)) return "invalid JSON";
  if (/missing.*dialogue|missing required/i.test(message)) return "OpenAI response missing required dialogue statements";
  if (/401|403|auth|api key/i.test(message)) return "OpenAI authentication failed";
  if (/429|rate/i.test(message)) return "OpenAI rate limit";
  if (/missing OPENAI_API_KEY/i.test(message)) return "missing OPENAI_API_KEY";
  return "OpenAI call failed";
}

export async function generatePdcFinalRecap({ modeId, modeLabel, userQuestion, activeRoster = [], observerRoster = [], latestPhase = null, meetingMemory = null, voteSummary = null, userInterventions = [], provider: requestedProvider, env, tierInfo = null }) {
  const params = { modeId, modeLabel, userQuestion, activeRoster, observerRoster, latestPhase, meetingMemory, voteSummary, userInterventions, env, tierInfo };
  const provider = requestedProvider || resolveDialogueProvider(env);
  if (provider === "placeholder") return { ...createPlaceholderFinalRecap(params), requestedProvider: "placeholder", actualProvider: "placeholder", modelName: "" };
  if (!hasPdcProvider({ ...params.env, PDC_DIALOGUE_PROVIDER: provider })) throw pdcProviderError("MODEL_NOT_CONFIGURED", 503);
  try {
    const result = provider === "gemini" || provider === "openai"
      ? await generateOpenAiFinalRecap({ ...params, provider, env: withPdcProviderBudget(params.env) })
      : await generateCloudflareFinalRecap(params);
    return normalizeCouncilMemberReferences(result, [...activeRoster, ...observerRoster], modeId, userQuestion);
  } catch (error) {
    throw safePdcProviderError(error);
  }
}

async function fallbackFinalRecapResult({ fallback, requestedProvider, failedProvider, reason, providerErrorShort, params }) {
  const fallbackProvider = resolveFallbackProvider(params.env, failedProvider);
  if (fallbackProvider === "cloudflare" && params.env?.AI) {
    try {
      const cloudflareResult = await generateCloudflareFinalRecap(params);
      return {
        ...cloudflareResult,
        requestedProvider,
        actualProvider: "cloudflare",
        fallbackUsed: true,
        fallbackReason: `${failedProvider} unavailable: ${reason}. Used Cloudflare fallback.`,
        providerErrorShort,
      };
    } catch (error) {
      const cloudflareMessage = String(error.message || "Cloudflare final recap fallback failed");
      return {
        ...fallback,
        requestedProvider,
        actualProvider: "placeholder",
        fallbackUsed: true,
        fallbackReason: `${failedProvider} unavailable: ${reason}. Cloudflare fallback failed: ${getFinalRecapFallbackReason(cloudflareMessage)}.`,
        providerErrorShort: cloudflareMessage.slice(0, 160),
        jsonParseFailed: /json/i.test(cloudflareMessage),
        modelName: String(params.env?.PDC_CLOUDFLARE_MODEL || defaultCloudflareModel),
      };
    }
  }
  return {
    ...fallback,
    requestedProvider,
    actualProvider: "placeholder",
    fallbackUsed: true,
    fallbackReason: fallbackProvider === "cloudflare" ? `${failedProvider} unavailable: ${reason}. Cloudflare fallback missing AI binding.` : `${failedProvider} unavailable: ${reason}. Used placeholder fallback.`,
    providerErrorShort,
    jsonParseFailed: /json/i.test(providerErrorShort || reason),
    modelName: failedProvider === "openai" ? getPdcFinalModel(params.env, params.tierInfo) : "",
  };
}

function getFinalRecapFallbackReason(message) {
  if (/json/i.test(message)) return "final recap JSON parse failed";
  return "Cloudflare final recap unavailable.";
}

export async function generatePdcAdvancedFinalAudit({ userQuestion, modeId, modeLabel, finalRecap = null, phases = [], latestPhase = null, meetingMemory = null, voteSummary = null, activeRoster = [], observerRoster = [], finalReintroducedPerspective = null, phaseDiagnostics = null, finalDiagnostics = null, pdcSessionId = "", manualTrigger = true, env }) {
  const model = getAdvancedAuditModel(env);
  const auditContext = buildAdvancedAuditPromptContext({ userQuestion, modeId, modeLabel, finalRecap, phases, latestPhase, meetingMemory, voteSummary, activeRoster, observerRoster, finalReintroducedPerspective, phaseDiagnostics, finalDiagnostics });
  const prompt = buildAdvancedAuditPrompt(auditContext.auditPackage);
  const contentDiagnostics = {
    advancedAuditEnabled: parseEnvBoolean(env?.PDC_ADVANCED_AUDIT_ENABLED, true),
    advancedAuditFounderOnly: parseEnvBoolean(env?.PDC_ADVANCED_AUDIT_FOUNDER_ONLY, true),
    advancedAuditAutoRun: parseEnvBoolean(env?.PDC_ADVANCED_AUDIT_AUTO_RUN, false),
    advancedAuditManualTrigger: manualTrigger === true,
    advancedAuditAlreadyExists: false,
    advancedAuditDuplicateCallBlocked: false,
    advancedAuditSessionId: normalizeShortText(pdcSessionId, 120),
    advancedAuditInFlight: true,
    advancedAuditProvider: "openai",
    advancedAuditRequestedModel: model,
    advancedAuditActualModel: model,
    advancedAuditFallbackUsed: false,
    advancedAuditFallbackReason: "",
    advancedAuditJsonParseFailed: false,
    advancedAuditSchemaName: "pdc_advanced_final_audit",
    advancedAuditStrict: true,
    advancedAuditDurationMs: 0,
    advancedAuditPromptCharLength: prompt.length,
    advancedAuditOutputCharLength: 0,
    advancedAuditCostOptimizationApplied: true,
    advancedAuditContextCompressed: auditContext.contextCompressed,
  };
  const startedAt = Date.now();
  const parsed = await callOpenAiJsonWithRetry({
    env,
    model,
    instructions: "You are an adaptive final decision layer for MapKAI PDC. Choose the right final answer shape for this specific decision, then convert the council context into the most useful decision package. Return structured JSON only. Do not invent votes, members, or meeting history.",
    prompt,
    schemaName: "pdc_advanced_final_audit",
    schema: pdcAdvancedFinalAuditSchema,
    maxOutputTokens: 2600,
    retryMaxOutputTokens: 3600,
    retryInstructions: "Return exactly one complete JSON object matching the advanced final audit schema. No markdown, no extra text.",
    diagnostics: contentDiagnostics,
    structuredOnly: true,
  });
  contentDiagnostics.advancedAuditDurationMs = Date.now() - startedAt;
  contentDiagnostics.advancedAuditOutputCharLength = contentDiagnostics.outputCharLength || 0;
  contentDiagnostics.advancedAuditInFlight = false;
  return normalizeAdvancedFinalAuditResult(parsed, { model, contentDiagnostics });
}

function parseEnvBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || value === "") return defaultValue;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function buildAdvancedAuditPromptContext(params) {
  let auditPackage = buildAdvancedAuditPackage(params, {
    phaseLimit: 10,
    phaseSummaryLength: 260,
    meetingMemoryLength: 1200,
    latestPhaseLength: 1200,
    voteSummaryLength: 1000,
    reintroducedLength: 800,
  });
  let contextCompressed = false;
  if (JSON.stringify(auditPackage).length > 12000) {
    contextCompressed = true;
    auditPackage = buildAdvancedAuditPackage(params, {
      phaseLimit: 6,
      phaseSummaryLength: 180,
      meetingMemoryLength: 600,
      latestPhaseLength: 700,
      voteSummaryLength: 700,
      reintroducedLength: 500,
    });
  }
  return { auditPackage, contextCompressed };
}

function buildAdvancedAuditPackage({ userQuestion, modeId, modeLabel, finalRecap, phases, latestPhase, meetingMemory, voteSummary, activeRoster, observerRoster, finalReintroducedPerspective, phaseDiagnostics, finalDiagnostics }, limits = {}) {
  const phaseLimit = limits.phaseLimit || 10;
  const phaseSummaryLength = limits.phaseSummaryLength || 260;
  const safePhases = (Array.isArray(phases) ? phases : []).slice(-10).map((phase) => ({
    label: normalizeShortText(phase?.label || phase?.phaseLabel, 100),
    roundNumber: Number(phase?.roundNumber) || 0,
    phaseType: normalizeShortText(phase?.phaseType, 8),
    summary: normalizeShortText(phase?.blueWhaleSummary?.text, phaseSummaryLength),
    voteSummary: phase?.voteSummary ? {
      leadingContributor: phase.voteSummary.leadingContributor || null,
      mostPressuredPerspective: phase.voteSummary.mostPressuredPerspective || null,
    } : null,
    archivedSpeakerId: normalizeShortText(phase?.rosterUpdate?.archivedSpeakerId, 80),
  })).slice(-phaseLimit);
  return {
    originalDecisionQuestion: normalizeShortText(userQuestion, 1200),
    modeId: normalizeShortText(modeId, 40),
    modeLabel: normalizeShortText(modeLabel, 80),
    normalFinalRecap: compactAdvancedAuditRecap(finalRecap),
    meetingMemory: compactAdvancedAuditObject(meetingMemory, limits.meetingMemoryLength || 1200),
    roundSummaries: safePhases,
    latestPhaseSummary: compactAdvancedAuditObject(latestPhase, limits.latestPhaseLength || 1200),
    voteSummary: compactAdvancedAuditObject(voteSummary, limits.voteSummaryLength || 1000),
    activeRoster: summarizeAdvancedAuditRoster(activeRoster),
    observerRoster: buildArchivedObserverSummaries(observerRoster),
    reintroducedPerspective: compactAdvancedAuditObject(finalReintroducedPerspective, limits.reintroducedLength || 800),
    debugMetadata: {
      phaseModel: normalizeShortText(phaseDiagnostics?.modelName || phaseDiagnostics?.actualModel || "", 80),
      finalRecapModel: normalizeShortText(finalDiagnostics?.modelName || finalDiagnostics?.actualModel || "", 80),
      numberOfRounds: safePhases.length,
      activeRosterCount: Array.isArray(activeRoster) ? activeRoster.length : 0,
      observerRosterCount: Array.isArray(observerRoster) ? observerRoster.length : 0,
    },
  };
}

function buildAdvancedAuditPrompt(auditPackage) {
  return `Advanced Final Audit task:
Your job is not to make the recap longer. Your job is to choose the right final answer shape for this decision and convert the council discussion into the most useful decision package for the user.

Openly understand the decision context, the nature of the decision, what the user really needs, and the main weakness of the normal Council Recap.
Then choose the most useful final answer shape for this specific decision. Do not force CEO, enterprise governance, product experiment, personal coaching, research, or communication framing unless the context actually needs it.
If the recap is over-governed, simplify it. If it is too soft, add execution discipline. If it is abstract, add concrete first steps. If it misses human impact, add stakeholder consequences. If it lacks signals, add light stage-appropriate success and stop signals. If it contains false precision, remove or downgrade those metrics. If communication matters, add a communication layer.

Do not merely repeat or critique the recap. Do not invent votes, members, facts, or meeting history. Do not send back forbidden game-like wording.

Compressed audit package:
${JSON.stringify(auditPackage).slice(0, 12500)}`;
}

function compactAdvancedAuditRecap(finalRecap) {
  const recap = finalRecap?.recap || finalRecap || {};
  return {
    decisionFrame: normalizeRecapText(recap.decisionFrame, 500),
    coreTension: normalizeRecapText(recap.coreTension, 500),
    condensedReview: normalizeRecapText(recap.condensedReview, 600),
    finalRecommendation: normalizeRecapText(recap.finalRecommendation, 600),
    nextActions: normalizeRecapList(recap.nextActions, 5),
    whatNotToDo: normalizeRecapList(recap.whatNotToDo, 5),
  };
}

function compactAdvancedAuditObject(value, maxLength) {
  if (!value) return null;
  try {
    const text = JSON.stringify(value);
    if (text.length <= maxLength) return JSON.parse(text);
    return { compactJson: text.slice(0, maxLength) };
  } catch {
    return normalizeShortText(value, maxLength);
  }
}

function summarizeAdvancedAuditRoster(roster) {
  return (Array.isArray(roster) ? roster : []).map((persona) => ({
    speakerId: persona.id,
    name: persona.englishName || persona.name || "",
    role: normalizeShortText(persona.role, 80),
  })).filter((item) => item.speakerId);
}

function normalizeAdvancedFinalAuditResult(parsed, { model, contentDiagnostics }) {
  const diagnosis = parsed?.adaptiveDiagnosis || {};
  const biasAudit = parsed?.biasAudit || {};
  const judgment = parsed?.improvedFinalJudgment || {};
  const adaptivePackage = parsed?.adaptiveFinalPackage || {};
  const display = parsed?.finalDisplay || {};
  const packageSections = Array.isArray(adaptivePackage.sections) ? adaptivePackage.sections : [];
  const normalizedDiagnosis = {
    decisionContext: normalizeRecapText(diagnosis.decisionContext, 700),
    decisionNature: normalizeRecapText(diagnosis.decisionNature, 500),
    userRealNeed: normalizeRecapText(diagnosis.userRealNeed, 700),
    recapMainWeakness: normalizeRecapText(diagnosis.recapMainWeakness, 700),
    recapSecondaryWeaknesses: normalizeRecapList(diagnosis.recapSecondaryWeaknesses, 6),
    recommendedOutputShape: normalizeRecapText(diagnosis.recommendedOutputShape, 500),
    whyThisShapeFits: normalizeRecapText(diagnosis.whyThisShapeFits, 700),
  };
  contentDiagnostics.advancedAuditDecisionContext = normalizedDiagnosis.decisionContext;
  contentDiagnostics.advancedAuditDecisionNature = normalizedDiagnosis.decisionNature;
  contentDiagnostics.advancedAuditRecommendedOutputShape = normalizedDiagnosis.recommendedOutputShape;
  contentDiagnostics.advancedAuditRecapMainWeakness = normalizedDiagnosis.recapMainWeakness;
  contentDiagnostics.advancedAuditAdaptivePackageIncluded = packageSections.length > 0;
  return {
    ok: true,
    provider: "openai",
    actualProvider: "openai",
    requestedProvider: "openai",
    modelName: model,
    actualModel: model,
    requestedModel: model,
    fallbackUsed: false,
    fallbackReason: "",
    jsonParseFailed: false,
    schemaName: "pdc_advanced_final_audit",
    strict: true,
    contentDiagnostics,
    audit: {
      adaptiveDiagnosis: normalizedDiagnosis,
      biasAudit: {
        mainBias: normalizeRecapText(biasAudit.mainBias, 500),
        secondaryBiases: normalizeRecapList(biasAudit.secondaryBiases, 6),
        overcomplicatedParts: normalizeRecapList(biasAudit.overcomplicatedParts, 6),
        missingSimplerPath: normalizeRecapText(biasAudit.missingSimplerPath, 500),
        stageMismatch: normalizeRecapText(biasAudit.stageMismatch, 500),
        falsePrecisionRisks: normalizeRecapList(biasAudit.falsePrecisionRisks, 6),
      },
      improvedFinalJudgment: {
        oneSentenceConclusion: normalizeRecapText(judgment.oneSentenceConclusion, 500),
        why: normalizeRecapText(judgment.why, 700),
        bestFirstStep: normalizeRecapText(judgment.bestFirstStep, 500),
        successSignals: normalizeRecapList(judgment.successSignals, 6),
        stopSignals: normalizeRecapList(judgment.stopSignals, 6),
        whatNotToDo: normalizeRecapList(judgment.whatNotToDo, 6),
      },
      adaptiveFinalPackage: {
        title: normalizeRecapText(adaptivePackage.title, 180),
        sections: packageSections.slice(0, 8).map((section) => ({
          heading: normalizeRecapText(section?.heading, 140),
          content: normalizeRecapText(section?.content, 900),
          bullets: normalizeRecapList(section?.bullets, 8),
        })).filter((section) => section.heading || section.content || section.bullets.length),
      },
      finalDisplay: {
        title: normalizeRecapText(display.title, 160),
        summary: normalizeRecapText(display.summary, 700),
        objectiveConclusion: normalizeRecapText(display.objectiveConclusion, 700),
        recommendedNextStep: normalizeRecapText(display.recommendedNextStep, 500),
      },
    },
  };
}

export function toCouncilRoomPersona(persona, modeId) {
  return {
    id: persona.id,
    displayName: persona.displayName || persona.englishName || persona.name,
    name: persona.name,
    englishName: persona.englishName,
    role: persona.role,
    responsibility: persona.responsibility,
    statement: persona.id === "orion-zhuge"
      ? modeId === "company"
        ? persona.placeholderStatementCompany
        : persona.placeholderStatementPersonal
      : persona.placeholderStatement,
  };
}

function buildDialogueLine({ speakerId, text, personas, stanceType = "update", targetSpeakerId = "", stanceSummary = "", contributionVote = null, concernVote = null }) {
  const speaker = personas.find((persona) => persona.id === speakerId);
  const target = targetSpeakerId ? personas.find((persona) => persona.id === targetSpeakerId) : null;
  if (!speaker) return null;
  return {
    speakerId,
    speakerName: speaker.englishName || speaker.name,
    speakerChineseName: speaker.name && speaker.name !== speaker.englishName ? speaker.name : "",
    speakerLocalName: speaker.name && speaker.name !== speaker.englishName ? speaker.name : "",
    role: speaker.role,
    stanceType,
    targetSpeakerId: target?.id || "",
    targetSpeakerName: target ? target.englishName || target.name : "",
    text,
    stanceSummary: stanceSummary || text,
    contributionVote,
    concernVote,
  };
}

function buildPlaceholderRound({ id, label, roundNumber, phaseType, entries, summary, personas, convergenceLevel = "low", shouldConsiderStopping = false, suggestedReasonToStop = "" }) {
  const normalizedEntries = entries.map(normalizePlaceholderEntry);
  const dialogue = normalizedEntries.map((entry, index) => {
    const withVotes = phaseType === "B" ? addPlaceholderVotes({ entry, index, entries: normalizedEntries, personas }) : entry;
    return buildDialogueLine({ ...withVotes, personas });
  }).filter(Boolean);
  const voteSummary = phaseType === "B" ? aggregateVoteSummary({ dialogue, personas }) : null;
  const rosterUpdate = phaseType === "B" ? buildRosterUpdate(voteSummary) : { shouldArchivePerspective: false, reason: "Position update phase only." };
  const activeTensions = phaseType === "A"
    ? ["current position", "strongest reason", "what matters now"]
    : ["trade-offs", "blind spots", "next clarification"];
  return {
    id,
    label,
    phaseLabel: label,
    roundNumber,
    phaseType,
    canContinue: true,
    canStopAndSummarize: true,
    dialogue,
    voteSummary,
    rosterUpdate,
    blueWhaleSummary: {
      title: "Blue Whale Summary",
      text: summary,
      strongestDisagreement: phaseType === "B" ? "Risk-first members challenged optimism-first members on timing and downside." : "The council is still mapping the main tension.",
      influenceShift: phaseType === "B" ? "Risk and execution views gained influence." : "Evidence and desire views established the opening frame.",
      unresolvedQuestion: phaseType === "B" ? "Which trade-off should govern the next move?" : "Which position deserves the strongest test?",
      convergenceLevel,
      shouldConsiderStopping,
      suggestedReasonToStop,
    },
    meetingMemory: {
      compactSummary: summary,
      activeTensions,
      phaseHistorySummary: summary,
      mainTension: activeTensions[0] || "",
      activeDisagreements: phaseType === "B" ? [voteSummary?.mostPressuredPerspective?.reasonSummary || "Perspectives are being narrowed for decision clarity."] : [],
      convergenceLevel,
      memberStates: buildMemberStates({ personas, entries: normalizedEntries, phaseType }),
      strongestViews: personas.slice(0, 3).map((persona) => persona.role),
      openQuestions: phaseType === "A" ? ["Which position has the strongest reason?"] : ["Which trade-off needs the next clarification?"],
      convergenceSignals: shouldConsiderStopping ? ["Several perspectives are pointing toward a narrower decision frame."] : [],
    },
  };
}

function addPlaceholderVotes({ entry, index, entries, personas }) {
  const speakerIndex = personas.findIndex((persona) => persona.id === entry.speakerId);
  const contributionTarget = personas[(speakerIndex + 1) % personas.length] || personas[0];
  const concernTarget = entry.targetSpeakerId
    ? personas.find((persona) => persona.id === entry.targetSpeakerId)
    : personas[(speakerIndex + 2) % personas.length] || contributionTarget;
  return {
    ...entry,
    contributionVote: {
      targetSpeakerId: contributionTarget?.id || "",
      targetSpeakerName: contributionTarget?.englishName || contributionTarget?.name || "",
      reason: `Their ${contributionTarget?.role || "perspective"} contribution sharpened this phase.`,
    },
    concernVote: {
      targetSpeakerId: concernTarget?.id || "",
      targetSpeakerName: concernTarget?.englishName || concernTarget?.name || "",
      reason: `This ${concernTarget?.role || "perspective"} needs the most pressure before the next phase.`,
    },
  };
}

function normalizePlaceholderEntry(entry) {
  if (Array.isArray(entry)) {
    const [speakerId, text, stanceType = "update", targetSpeakerId = "", stanceSummary = ""] = entry;
    return { speakerId, text, stanceType, targetSpeakerId, stanceSummary };
  }
  return entry || {};
}

function buildMemberStates({ personas, entries, phaseType }) {
  const normalizedEntries = entries.map(normalizePlaceholderEntry);
  return Object.fromEntries(personas.map((persona) => {
    const entry = normalizedEntries.find((item) => item.speakerId === persona.id) || {};
    return [persona.id, {
      stance: entry.stanceSummary || entry.text || persona.statement || "",
      supports: entry.stanceType === "support" || entry.stanceType === "build" ? [entry.targetSpeakerId].filter(Boolean) : [],
      challenges: entry.stanceType === "challenge" ? [entry.targetSpeakerId].filter(Boolean) : [],
      lastContribution: entry.text || "",
      changedMind: phaseType === "A" && Boolean(entry.targetSpeakerId),
    }];
  }));
}

function aggregateVoteSummary({ dialogue, personas }) {
  const contributionVotes = collectVotes({ dialogue, key: "contributionVote" });
  const concernVotes = collectVotes({ dialogue, key: "concernVote" });
  const leadingContributor = summarizeTopVote(contributionVotes);
  const mostPressuredPerspective = summarizeTopVote(concernVotes);
  const topConcern = concernVotes[0] || null;
  const tiedConcern = concernVotes.length > 1 && topConcern && concernVotes[1].count === topConcern.count;
  return {
    contributionVotes,
    concernVotes,
    leadingContributor: leadingContributor
      ? { speakerId: leadingContributor.targetSpeakerId, speakerName: leadingContributor.targetSpeakerName, count: leadingContributor.count, reasonSummary: leadingContributor.reasons[0] || "" }
      : null,
    mostPressuredPerspective: mostPressuredPerspective
      ? { speakerId: mostPressuredPerspective.targetSpeakerId, speakerName: mostPressuredPerspective.targetSpeakerName, count: mostPressuredPerspective.count, reasonSummary: mostPressuredPerspective.reasons[0] || "" }
      : null,
    suggestedArchivedPerspective: topConcern && !tiedConcern
      ? { speakerId: topConcern.targetSpeakerId, speakerName: topConcern.targetSpeakerName, reason: topConcern.reasons[0] || "This perspective needs observer status for now." }
      : null,
    shouldArchivePerspective: Boolean(topConcern && !tiedConcern),
  };
}

function collectVotes({ dialogue, key }) {
  const tally = new Map();
  dialogue.forEach((line) => {
    const vote = line?.[key] || {};
    if (!vote.targetSpeakerId) return;
    if (!tally.has(vote.targetSpeakerId)) {
      tally.set(vote.targetSpeakerId, {
        targetSpeakerId: vote.targetSpeakerId,
        targetSpeakerName: vote.targetSpeakerName || vote.targetSpeakerId,
        count: 0,
        reasons: [],
      });
    }
    const row = tally.get(vote.targetSpeakerId);
    row.count += 1;
    if (vote.reason) row.reasons.push(vote.reason);
  });
  return Array.from(tally.values()).sort((a, b) => b.count - a.count || a.targetSpeakerName.localeCompare(b.targetSpeakerName));
}

function summarizeTopVote(rows) {
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

function buildRosterUpdate(voteSummary) {
  if (!voteSummary?.shouldArchivePerspective || !voteSummary.suggestedArchivedPerspective?.speakerId) {
    return { shouldArchivePerspective: false, reason: "No clear narrowing consensus yet." };
  }
  return {
    shouldArchivePerspective: true,
    archivedSpeakerId: voteSummary.suggestedArchivedPerspective.speakerId,
    archivedSpeakerName: voteSummary.suggestedArchivedPerspective.speakerName,
    reason: voteSummary.suggestedArchivedPerspective.reason,
  };
}

function buildPlaceholderRounds({ modeId, personas }) {
  const isCompany = modeId === "company";
  const roundOne = isCompany
    ? [
        ["rex-velocity", "I start from demand: if this does not create visible user pull, the rest is internal polish.", "update", "", "Growth needs proof of user pull."],
        ["vera-flow", "I agree with Rex on value, but the first minute must be clear before any growth signal is trustworthy.", "build", "rex-velocity", "UX clarity qualifies growth signals."],
        ["max-stack", "I support Vera's caution: unclear limits will turn a promising pilot into avoidable cost and failure risk.", "support", "vera-flow", "System limits must be visible."],
        ["nina-story", "I want to separate trust from ambition; users must feel supported, not directed by MapKAI.", "clarify", "", "Trust language is the boundary."],
        ["wang-zhibai", "Nina's trust point needs a visual counterpart: the room must look calm enough for serious decisions.", "build", "nina-story", "Visual calm supports trust."],
        ["owen-deep", "I would watch what users actually repeat in feedback, not only what they praise once.", "clarify", "", "Learning signal matters more than applause."],
        ["adrian-north", "I agree with Owen that learning matters, but the pilot should still serve MapKAI's long-term positioning.", "build", "owen-deep", "Learning must fit strategy."],
        ["mira-sprint", "I challenge Adrian's long view slightly: strategy only helps if the first loop stays small enough to run.", "challenge", "adrian-north", "Execution scope must stay small."],
        ["orion-zhuge", "I would treat Mira's small loop as the right timing signal: open a controlled door, not the whole city gate.", "build", "mira-sprint", "Timing favors controlled opening."],
      ]
    : [
        ["ethan-shen", "I start with evidence: decide what information is missing before the choice becomes emotional momentum.", "update", "", "Evidence comes first."],
        ["clara-lin", "Ethan is right about facts, but I would also ask whether this reflects what you actually want.", "build", "ethan-shen", "Desire must be examined too."],
        ["marcus-lu", "I challenge Clara's desire-first pull: if the downside is not survivable, wanting it is not enough.", "challenge", "clara-lin", "Downside can override desire."],
        ["adrian-xu", "Marcus is right about downside, but I still want to test whether this opens a meaningful long-term path.", "build", "marcus-lu", "Opportunity deserves a test."],
        ["felix-jiang", "I would not accept Adrian versus Marcus as a binary; a small third path may reveal the truth.", "clarify", "adrian-xu", "Third path can test tension."],
        ["iris-song", "I want to challenge Clara and Felix: desire and creativity can both hide avoidance if the harder answer is being delayed.", "challenge", "clara-lin", "Self-deception may hide in attractive options."],
        ["julian-cheng", "I build on Iris: the honest answer should include who is affected and whose trust is at stake.", "build", "iris-song", "Relationships reveal hidden cost."],
        ["caleb-gu", "Julian's relationship point matters, but the choice also has to fit your actual time and energy.", "clarify", "julian-cheng", "Sustainability limits the choice."],
        ["orion-zhuge", "I would connect Caleb and Adrian: even a good path needs the right moment and enough momentum.", "build", "caleb-gu", "Timing connects opportunity and energy."],
      ];
  const roundTwo = isCompany
    ? [
        ["rex-velocity", "I challenge Max: cost limits matter, but if users do not feel value quickly, there is nothing worth scaling.", "challenge", "max-stack", "Traction must precede scaling concerns."],
        ["vera-flow", "Rex is right about fast value, but his signal is invalid if the first minute is confusing.", "challenge", "rex-velocity", "UX clarity validates traction."],
        ["max-stack", "I challenge Rex's growth-first view: traction is dangerous if cost limits and failure behavior are unclear.", "challenge", "rex-velocity", "Growth without limits is fragile."],
        ["nina-story", "I want to challenge Adrian: strategic ambition will backfire if users think MapKAI is making decisions for them.", "challenge", "adrian-north", "Brand trust constrains strategy."],
        ["wang-zhibai", "Nina is right, and the visual room must make that boundary feel calm rather than defensive.", "support", "nina-story", "Design expresses trust."],
        ["owen-deep", "I challenge Mira: a small loop is useful only if feedback is specific enough to teach us something.", "challenge", "mira-sprint", "Feedback quality defines the pilot."],
        ["adrian-north", "Owen is right about learning, but the learning must connect back to MapKAI's long-term boundary.", "build", "owen-deep", "Learning needs strategic frame."],
        ["mira-sprint", "I accept Owen's challenge and would make the first loop smaller, with one clear feedback question.", "update", "owen-deep", "Execution changes toward sharper feedback."],
        ["orion-zhuge", "Mira's adjustment is the timing answer: make the first gate small enough to close and real enough to learn from.", "build", "mira-sprint", "Timing favors reversible launch."],
      ]
    : [
        ["ethan-shen", "I challenge Clara: before trusting the emotional signal, define what evidence would change your mind.", "challenge", "clara-lin", "Emotion needs evidence test."],
        ["clara-lin", "Ethan is right about evidence, but do not dismiss desire just because it is hard to measure.", "build", "ethan-shen", "Desire remains valid evidence."],
        ["marcus-lu", "I challenge Adrian's optimism: if the downside is not survivable, long-term opportunity does not matter yet.", "challenge", "adrian-xu", "Survivable downside comes first."],
        ["adrian-xu", "Marcus is right about survivability, but the opportunity still deserves a one-year relevance test.", "build", "marcus-lu", "Opportunity should be time-tested."],
        ["felix-jiang", "Marcus and Adrian are both too binary; test a small third path before forcing a full yes or no.", "clarify", "marcus-lu", "Experiment resolves binary tension."],
        ["iris-song", "I want to challenge Clara: desire can be real, but it can also hide avoidance.", "challenge", "clara-lin", "Desire may mask avoidance."],
        ["julian-cheng", "I build on Iris: the honest version of this decision includes who must be informed or protected.", "build", "iris-song", "Relationships test honesty."],
        ["caleb-gu", "Julian is right, but do not choose a path your current energy cannot sustain.", "support", "julian-cheng", "Energy limits implementation."],
        ["orion-zhuge", "I would synthesize Caleb and Adrian: the right move depends on whether the moment is opening or closing.", "build", "caleb-gu", "Timing decides pace."],
      ];

  return [
    buildPlaceholderRound({
      id: "round-1a",
      label: "Round 1A — Position Update",
      roundNumber: 1,
      phaseType: "A",
      entries: roundOne,
      personas,
      summary: isCompany
        ? "Blue Whale Summary: The opening round surfaced the first layer of growth potential, user experience, technical limits, brand trust, visual quality, user feedback, strategy, execution, and timing."
        : "Blue Whale Summary: The opening round surfaced the first layer of facts, desire, risks, opportunities, alternatives, blind spots, relationships, time-energy fit, and timing.",
    }),
    buildPlaceholderRound({
      id: "round-1b",
      label: "Round 1B — Voting & Pressure Check",
      roundNumber: 1,
      phaseType: "B",
      entries: roundTwo,
      personas,
      summary: "Blue Whale Summary: The council has started to clarify trade-offs and narrow the next question. A live model will later make this discussion deeper and more adaptive.",
      convergenceLevel: "medium",
    }),
  ];
}

function createPlaceholderDialogueResult({ modeId, sessionRoster, roundNumber = 1, phaseType = "A", previousSummary = "", meetingMemory = null, userIntervention = "" }) {
  const rounds = buildPlaceholderRounds({ modeId, personas: sessionRoster });
  const requestedPhase = roundNumber === 1 && phaseType === "A"
    ? rounds[0]
    : createGenericPlaceholderPhase({ modeId, personas: sessionRoster, roundNumber, phaseType, previousSummary, meetingMemory, userIntervention });
  const firstRound = requestedPhase || rounds[0] || { label: "Round 1A — Position Update", dialogue: [] };
  return {
    provider: "placeholder",
    modeId,
    currentRoundLabel: firstRound.label,
    dialogue: firstRound.dialogue,
    rounds: [firstRound],
    blueWhaleSummary: firstRound.blueWhaleSummary,
  };
}

function createGenericPlaceholderPhase({ modeId, personas, roundNumber, phaseType, previousSummary, meetingMemory, userIntervention }) {
  const normalizedPhaseType = String(phaseType).toUpperCase() === "B" ? "B" : "A";
  const labelPrefix = Number(roundNumber) >= 5 ? "Final Round" : `Round ${roundNumber}${normalizedPhaseType}`;
  const label = `${labelPrefix} — ${normalizedPhaseType === "A" ? "Position Update" : "Voting & Pressure Check"}`;
  const guidance = userIntervention ? ` User guidance: ${userIntervention}` : "";
  const entries = personas.map((persona) => {
    const target = getTargetPersona(persona, personas);
    return [
      persona.id,
      normalizedPhaseType === "A"
        ? getPlaceholderPositionText({ persona, modeId, guidance })
        : getPlaceholderChallengeText({ persona, target, modeId, guidance }),
      normalizedPhaseType === "A" ? "update" : getPlaceholderStanceType(persona),
      normalizedPhaseType === "A" ? "" : target.id,
      normalizedPhaseType === "A" ? `${persona.role} stance updated from memory.` : `${persona.role} responds to ${target.role}.`,
    ];
  });
  const summary = normalizedPhaseType === "A"
    ? `Blue Whale Summary: This phase continued from the prior memory and refreshed the council's positions around the current decision tension.${guidance}`
    : `Blue Whale Summary: This phase continued the meeting by challenging prior views and narrowing what the next phase should examine.${guidance}`;
  const phase = buildPlaceholderRound({
    id: `round-${roundNumber}${normalizedPhaseType.toLowerCase()}`,
    label,
    roundNumber,
    phaseType: normalizedPhaseType,
    entries,
    summary,
    personas,
    convergenceLevel: Number(roundNumber) >= 3 && normalizedPhaseType === "B" ? "high" : Number(roundNumber) >= 2 ? "medium" : "low",
    shouldConsiderStopping: Number(roundNumber) >= 3 && normalizedPhaseType === "B",
    suggestedReasonToStop: Number(roundNumber) >= 3 && normalizedPhaseType === "B" ? "The main tension is now clearer and may be ready for a final recap." : "",
  });
  phase.previousSummary = previousSummary || "";
  phase.meetingMemory = {
    ...phase.meetingMemory,
    ...(meetingMemory || {}),
    memberStates: phase.meetingMemory.memberStates,
    activeDisagreements: phase.meetingMemory.activeDisagreements,
    convergenceLevel: phase.meetingMemory.convergenceLevel,
  };
  return phase;
}

function getTargetPersona(persona, personas) {
  const index = Math.max(0, personas.findIndex((item) => item.id === persona.id));
  return personas[(index + personas.length - 1) % personas.length] || personas[0] || persona;
}

function getPlaceholderPositionText({ persona, modeId, guidance }) {
  const personal = {
    "ethan-shen": "I would first separate known facts from assumptions before the council moves further.",
    "clara-lin": "I would keep the emotional signal visible, because ignored desire often returns as hesitation.",
    "marcus-lu": "I would define the downside clearly enough to know whether it is survivable.",
    "adrian-xu": "I would test whether this still matters when viewed from a longer horizon.",
    "felix-jiang": "I would look for a smaller third path before forcing a full yes-or-no choice.",
    "iris-song": "I would ask whether fear, pride, or avoidance is quietly steering the decision.",
    "julian-cheng": "I would map who needs to be informed, protected, or invited into the decision.",
    "caleb-gu": "I would check whether the decision fits the user's real time and energy.",
    "orion-zhuge": "I would read the timing carefully and ask whether the moment is opening or closing.",
  };
  const company = {
    "rex-velocity": "I would test whether this creates real user traction, not only internal excitement.",
    "vera-flow": "I would make the first minute clear enough that users can reach the deeper value.",
    "max-stack": "I would keep cost limits, failure behavior, and reliability visible before scaling.",
    "nina-story": "I would protect the trust language so the product stays reflection support.",
    "wang-zhibai": "I would keep the experience calm and premium so the decision feels respected.",
    "owen-deep": "I would make sure the pilot teaches us what users actually value.",
    "adrian-north": "I would check whether this strengthens MapKAI's direction instead of widening the scope too early.",
    "mira-sprint": "I would reduce the next step to the smallest useful test.",
    "orion-zhuge": "I would open a controlled door rather than widen access all at once.",
  };
  return `${(modeId === "company" ? company : personal)[persona.id] || persona.statement || `I would update the ${persona.role} position based on the latest summary.`}${guidance}`;
}

function getPlaceholderChallengeText({ persona, target, modeId, guidance }) {
  const targetName = target?.englishName || target?.name || "that view";
  const personal = {
    "ethan-shen": `I would ask ${targetName} what evidence would actually change their mind.`,
    "clara-lin": `I agree facts matter, but I challenge the council not to flatten a real emotional signal.`,
    "marcus-lu": `I challenge Adrian's optimism: if the downside is not survivable, opportunity should wait.`,
    "adrian-xu": `Marcus is right about downside, but risk should not erase a meaningful long-term opening.`,
    "felix-jiang": `Marcus is right about risk, but this does not need a full yes-or-no decision; test a smaller path first.`,
    "iris-song": `I challenge Clara's emotional certainty: desire can be real, but it can also hide avoidance.`,
    "julian-cheng": `I would press Felix to include the people affected by any smaller experiment.`,
    "caleb-gu": `I challenge the most ambitious plan if it cannot survive the user's actual weekly energy.`,
    "orion-zhuge": `I would challenge the council to notice whether the timing supports action or patience.`,
  };
  const company = {
    "rex-velocity": `I challenge Adrian's strategic caution if it prevents testing real demand.`,
    "vera-flow": `Max is right about limits, but if users are confused in the first minute, scale will not matter.`,
    "max-stack": `I challenge Rex's growth-first view: traction is dangerous if cost limits are unclear.`,
    "nina-story": `I challenge any expansion that makes users think MapKAI is deciding for them.`,
    "wang-zhibai": `I would press the council not to treat visual trust as decoration; it shapes whether users believe the room.`,
    "owen-deep": `I challenge vague success signals; the pilot needs feedback we can actually learn from.`,
    "adrian-north": `I challenge Rex's urgency if it pulls MapKAI away from its long-term position.`,
    "mira-sprint": `I would challenge every extra feature until the first working loop is proven.`,
    "orion-zhuge": `I would challenge the council to keep this first gate small enough to close.`,
  };
  return `${(modeId === "company" ? company : personal)[persona.id] || `I would challenge ${targetName}'s assumption and make the next trade-off clearer.`}${guidance}`;
}

function getPlaceholderStanceType(persona) {
  if (["felix-jiang", "vera-flow", "adrian-xu"].includes(persona.id)) return "build";
  if (["ethan-shen", "owen-deep"].includes(persona.id)) return "clarify";
  return "challenge";
}

async function generateOpenAiDialogue({ modeId, modeLabel, sessionRoster, observerRoster = [], userQuestion, roundNumber = 1, phaseType = "A", previousSummary = "", meetingMemory = null, userIntervention = "", env, tierInfo = null, provider = "openai" }) {
  const model = getPdcPhaseModel(env, tierInfo, provider);
  const phaseLabelPrefix = Number(roundNumber) >= 5 ? "Final Round" : `Round ${roundNumber}${phaseType}`;
  const phaseLabel = `${phaseLabelPrefix} — ${phaseType === "A" ? "Position Update" : "Voting & Pressure Check"}`;
  let retryUsed = false;
  let structuredOutputRepairAttempted = false;
  let structuredOutputRepairSucceeded = false;
  let duplicateSpeakerRecoveryUsed = false;
  let structuredOutputValidationDiagnostics = null;
  let repairDiagnosticsMerged = false;
  const startedAt = Date.now();
  let response = await requestOpenAiDialogueJson({ env, model, provider, modeLabel, sessionRoster, observerRoster, userQuestion, roundNumber, phaseType, phaseLabel, previousSummary, meetingMemory, userIntervention });
  let parsed = response.parsed;
  let normalized;
  try {
    normalized = normalizeOpenAiStructuredPhaseDialogue({ modeId, sessionRoster, parsed, roundNumber, phaseType, phaseLabel, previousSummary });
  } catch (error) {
    if (!isOpenAiStructuredPhaseValidationError(error)) throw error;
    structuredOutputValidationDiagnostics = error.pdcDiagnostics || null;
    structuredOutputRepairAttempted = true;
    retryUsed = true;
    const repairStartedAt = Date.now();
    response = await requestOpenAiDialogueJson({
      provider,
      env,
      model,
      modeLabel,
      sessionRoster,
      observerRoster,
      userQuestion,
      roundNumber,
      phaseType,
      phaseLabel,
      previousSummary,
      meetingMemory,
      userIntervention,
      retryReason: buildOpenAiStructuredOutputRepairReason(structuredOutputValidationDiagnostics, sessionRoster),
    });
    parsed = response.parsed;
    try {
      normalized = normalizeOpenAiStructuredPhaseDialogue({ modeId, sessionRoster, parsed, roundNumber, phaseType, phaseLabel, previousSummary, retryUsed: true });
      structuredOutputRepairSucceeded = true;
    } catch (repairError) {
      if (!isOpenAiStructuredPhaseValidationError(repairError) || !canRecoverDuplicateSpeakerOutput(repairError.pdcDiagnostics)) throw repairError;
      structuredOutputValidationDiagnostics = repairError.pdcDiagnostics || structuredOutputValidationDiagnostics;
      normalized = normalizeOpenAiStructuredPhaseDialogue({ modeId, sessionRoster, parsed, roundNumber, phaseType, phaseLabel, previousSummary, retryUsed: true, allowDuplicateSpeakerRecovery: true });
      structuredOutputRepairSucceeded = true;
      duplicateSpeakerRecoveryUsed = true;
    }
    duplicateSpeakerRecoveryUsed = duplicateSpeakerRecoveryUsed || (structuredOutputValidationDiagnostics?.duplicateSpeakerIds || []).length > 0;
    if (normalized.contentDiagnostics) {
      Object.assign(normalized.contentDiagnostics, response.contentDiagnostics, {
        promptCharLength: structuredOutputValidationDiagnostics?.promptCharLength || response.contentDiagnostics.promptCharLength,
        approximateInputTokenEstimate: structuredOutputValidationDiagnostics?.approximateInputTokenEstimate || response.contentDiagnostics.approximateInputTokenEstimate,
        outputCharLength: response.contentDiagnostics.outputCharLength,
      });
      normalized.contentDiagnostics.openAiDurationMs = repairStartedAt - startedAt;
      normalized.contentDiagnostics.retryDurationMs = Date.now() - repairStartedAt;
      normalized.contentDiagnostics.totalPhaseDurationMs = Date.now() - startedAt;
      applyOpenAiStructuredRepairDiagnostics(normalized.contentDiagnostics, {
        structuredOutputValidationDiagnostics,
        structuredOutputRepairAttempted,
        structuredOutputRepairSucceeded,
        duplicateSpeakerRecoveryUsed,
      });
      applyPhaseDiagnosticAliases(normalized.contentDiagnostics);
      repairDiagnosticsMerged = true;
    }
  }
  if (normalized.contentDiagnostics && !repairDiagnosticsMerged) {
    Object.assign(normalized.contentDiagnostics, response.contentDiagnostics);
    normalized.contentDiagnostics.openAiDurationMs = response.contentDiagnostics.openAiDurationMs || Date.now() - startedAt;
    normalized.contentDiagnostics.totalPhaseDurationMs = Date.now() - startedAt;
    applyOpenAiStructuredRepairDiagnostics(normalized.contentDiagnostics, {
      structuredOutputValidationDiagnostics,
      structuredOutputRepairAttempted,
      structuredOutputRepairSucceeded,
      duplicateSpeakerRecoveryUsed,
    });
    applyPhaseDiagnosticAliases(normalized.contentDiagnostics);
  }
  const shouldRetry = !structuredOutputRepairAttempted && (normalized.contentDiagnostics?.defaultTemplateMatched === true
    || normalized.contentDiagnostics?.templateContentDetected === true
    || normalized.contentDiagnostics?.modelStatementCount < Math.min(sessionRoster.length, 9)
    || normalized.contentDiagnostics?.crossMemberTargetCountBelowMinimum === true);
  if (shouldRetry) {
    retryUsed = true;
    const retryStartedAt = Date.now();
    response = await requestOpenAiDialogueJson({
      provider,
      env,
      model,
      modeLabel,
      sessionRoster,
      observerRoster,
      userQuestion,
      roundNumber,
      phaseType,
      phaseLabel,
      previousSummary,
      meetingMemory,
      userIntervention,
      retryReason: normalized.contentDiagnostics?.defaultTemplateMatched
        ? "Previous output matched persona default templates."
        : normalized.contentDiagnostics?.templateContentDetected
          ? `Previous output contained generic template phrases: ${normalized.contentDiagnostics.templateMatchedPhrases.join(", ")}.`
        : normalized.contentDiagnostics?.crossMemberTargetCountBelowMinimum
          ? `Previous output had only ${normalized.contentDiagnostics.validTargetSpeakerCount || 0} valid targeted statements. Later phases need at least ${normalized.contentDiagnostics.minimumTargetSpeakerCount || 0} statements with targetSpeakerId pointing to an active member.`
        : "Previous output missed one or more council member statements.",
    });
    parsed = response.parsed;
    normalized = normalizeOpenAiStructuredPhaseDialogue({ modeId, sessionRoster, parsed, roundNumber, phaseType, phaseLabel, previousSummary, retryUsed: true });
    if (normalized.contentDiagnostics) {
      Object.assign(normalized.contentDiagnostics, response.contentDiagnostics, {
        promptCharLength: normalized.contentDiagnostics.promptCharLength || response.contentDiagnostics.promptCharLength,
        approximateInputTokenEstimate: normalized.contentDiagnostics.approximateInputTokenEstimate || response.contentDiagnostics.approximateInputTokenEstimate,
        outputCharLength: response.contentDiagnostics.outputCharLength,
      });
      normalized.contentDiagnostics.openAiDurationMs = retryStartedAt - startedAt;
      normalized.contentDiagnostics.retryDurationMs = Date.now() - retryStartedAt;
      normalized.contentDiagnostics.totalPhaseDurationMs = Date.now() - startedAt;
      normalized.contentDiagnostics.contentQualityRetryUsed = true;
      applyOpenAiStructuredRepairDiagnostics(normalized.contentDiagnostics, {
        structuredOutputValidationDiagnostics,
        structuredOutputRepairAttempted,
        structuredOutputRepairSucceeded,
        duplicateSpeakerRecoveryUsed,
      });
      applyPhaseDiagnosticAliases(normalized.contentDiagnostics);
    }
  }
  if (normalized.contentDiagnostics?.defaultTemplateMatched) {
    throw new Error("OpenAI output matched default template");
  }
  if (normalized.contentDiagnostics?.templateContentDetected) {
    throw new Error(`OpenAI output contained template content: ${normalized.contentDiagnostics.templateMatchedPhrases.join(", ")}`);
  }
  if (normalized.contentDiagnostics?.modelStatementCount < Math.min(sessionRoster.length, 9)) {
    throw new Error("OpenAI response missing required dialogue statements");
  }
  if (normalized.contentDiagnostics?.crossMemberTargetCountBelowMinimum) {
    throw new Error("OpenAI response missing required cross-member debate targets");
  }
  if (retryUsed && normalized.contentDiagnostics) normalized.contentDiagnostics.retryUsed = true;
  if (normalized.contentDiagnostics) {
    applyOpenAiStructuredRepairDiagnostics(normalized.contentDiagnostics, {
      structuredOutputValidationDiagnostics,
      structuredOutputRepairAttempted,
      structuredOutputRepairSucceeded,
      duplicateSpeakerRecoveryUsed,
    });
    applyPhaseDiagnosticAliases(normalized.contentDiagnostics);
  }
  return markProviderResult(normalized, { requestedProvider: provider, actualProvider: provider, modelName: model });
}

function isOpenAiStructuredPhaseValidationError(error) {
  return ["openai_phase_roster", "openai_phase_votes"].includes(error?.pdcValidationType);
}

function canRecoverDuplicateSpeakerOutput(diagnostics = {}) {
  return (diagnostics.duplicateSpeakerIds || []).length > 0
    && !(diagnostics.missingSpeakerIds || []).length
    && !(diagnostics.invalidSpeakerIds || []).length
    && !(diagnostics.invalidTargetIds || []).length
    && diagnostics.allActiveSpeakersPresent === true;
}

function buildOpenAiStructuredOutputRepairReason(diagnostics = {}, sessionRoster = []) {
  const expectedSpeakerIds = sessionRoster.map((persona) => persona.id).filter(Boolean);
  if (diagnostics.voteValidationFailed) {
    return `Your previous B-phase memberHistoryPatch contained incomplete or invalid votes. Return exactly one history row for each active speakerId: ${expectedSpeakerIds.join(", ")}. Every row must provide both contributionVoteGiven and concernVoteGiven as active speakerIds, plus a nonempty contribution reason in stanceShift and concern reason in historyNote. Do not use null, unknown, or archived targets. Return the complete JSON object again, not a patch, preserving exactly one visible statement for every active speakerId.`;
  }
  const parts = [
    `Your previous structured output did not contain exactly one visible statement for each active speakerId.`,
    `Expected active speakerIds, exactly once each: ${expectedSpeakerIds.join(", ")}.`,
  ];
  if ((diagnostics.duplicateSpeakerIds || []).length) parts.push(`Duplicate speakerIds found: ${diagnostics.duplicateSpeakerIds.join(", ")}. Keep exactly one statement for each duplicate speakerId.`);
  if ((diagnostics.missingSpeakerIds || []).length) parts.push(`Missing speakerIds found: ${diagnostics.missingSpeakerIds.join(", ")}. Add exactly one statement for each missing active speakerId.`);
  if ((diagnostics.invalidSpeakerIds || []).length) parts.push(`Invalid speakerIds found: ${diagnostics.invalidSpeakerIds.join(", ")}. Remove them; observers and archived members must not speak.`);
  if ((diagnostics.invalidTargetIds || []).length) parts.push(`Invalid targetSpeakerIds found: ${diagnostics.invalidTargetIds.join(", ")}. targetSpeakerId must be null or one of the expected active speakerIds only.`);
  parts.push("Return the full JSON object again, not a patch. Preserve the same phase context and strict schema.");
  return parts.join(" ");
}

function applyOpenAiStructuredRepairDiagnostics(diagnostics, { structuredOutputValidationDiagnostics = null, structuredOutputRepairAttempted = false, structuredOutputRepairSucceeded = false, duplicateSpeakerRecoveryUsed = false } = {}) {
  if (!diagnostics) return diagnostics;
  diagnostics.duplicateSpeakerIds = Array.from(new Set([
    ...((structuredOutputValidationDiagnostics?.duplicateSpeakerIds || []).filter(Boolean)),
    ...((diagnostics.duplicateSpeakerIds || []).filter(Boolean)),
  ]));
  diagnostics.missingSpeakerIds = Array.from(new Set([
    ...((structuredOutputValidationDiagnostics?.missingSpeakerIds || []).filter(Boolean)),
    ...((diagnostics.missingSpeakerIds || []).filter(Boolean)),
  ]));
  diagnostics.invalidSpeakerIds = Array.from(new Set([
    ...((structuredOutputValidationDiagnostics?.invalidSpeakerIds || []).filter(Boolean)),
    ...((diagnostics.invalidSpeakerIds || []).filter(Boolean)),
  ]));
  diagnostics.invalidTargetIds = Array.from(new Set([
    ...((structuredOutputValidationDiagnostics?.invalidTargetIds || []).filter(Boolean)),
    ...((diagnostics.invalidTargetIds || []).filter(Boolean)),
  ]));
  diagnostics.structuredOutputRepairAttempted = structuredOutputRepairAttempted === true;
  diagnostics.structuredOutputRepairSucceeded = structuredOutputRepairSucceeded === true;
  diagnostics.duplicateSpeakerRecoveryUsed = duplicateSpeakerRecoveryUsed === true;
  diagnostics.bPhaseVoteRepairUsed = structuredOutputValidationDiagnostics?.voteValidationFailed === true;
  return diagnostics;
}

async function requestOpenAiDialogueJson({ env, model, modeLabel, sessionRoster, observerRoster = [], userQuestion, roundNumber, phaseType, phaseLabel, previousSummary, meetingMemory, userIntervention, retryReason = "", provider = "openai" }) {
  const prompt = buildOpenAiDialoguePrompt({ modeLabel, sessionRoster, observerRoster, userQuestion, roundNumber, phaseType, phaseLabel, previousSummary, meetingMemory, userIntervention, retryReason });
  const maxOutputTokens = resolveOpenAiPhaseMaxOutputTokens(env, phaseType);
  const contentDiagnostics = createOpenAiPhasePromptDiagnostics({ prompt, sessionRoster, observerRoster, meetingMemory, maxOutputTokens });
  const parsed = await (provider === "gemini" ? callGeminiJsonWithRetry : callOpenAiJsonWithRetry)({
    env,
    model,
    instructions: "You write concise structured PDC decision reflection dialogue for the user's exact decision question. Return JSON only. Do not include markdown, hidden reasoning, generic templates, role descriptions, or professional advice claims.",
    prompt,
    schemaName: "pdc_phase_dialogue",
    schema: pdcOpenAiPhaseSchema,
    maxOutputTokens,
    retryMaxOutputTokens: openAiPhaseRetryMaxOutputTokens,
    retryInstructions: "The previous response could not be parsed as valid JSON for the required schema. Return only one complete valid JSON object that matches the schema exactly. No markdown, comments, or trailing text.",
    diagnostics: contentDiagnostics,
    structuredOnly: true,
  });
  return { parsed, contentDiagnostics };
}

async function generateCloudflareDialogue({ modeId, modeLabel, sessionRoster, observerRoster = [], userQuestion, roundNumber = 1, phaseType = "A", previousSummary = "", meetingMemory = null, userIntervention = "", env }) {
  // To enable Cloudflare Workers AI, configure a Workers AI binding named AI in the Cloudflare Pages project settings.
  // If the AI binding is absent or fails, PDC falls back to placeholder dialogue.
  const model = String(env.PDC_CLOUDFLARE_MODEL || defaultCloudflareModel).trim();
  const phaseLabelPrefix = Number(roundNumber) >= 5 ? "Final Round" : `Round ${roundNumber}${phaseType}`;
  const phaseLabel = `${phaseLabelPrefix} — ${phaseType === "A" ? "Position Update" : "Voting & Pressure Check"}`;
  const prompt = buildCloudflareDialoguePrompt({ modeLabel, sessionRoster, userQuestion, roundNumber, phaseType, phaseLabel, previousSummary, meetingMemory, userIntervention });
  const startedAt = Date.now();
  const result = await env.AI.run(model, {
    messages: [
      {
        role: "system",
        content: "You write concise structured decision reflection dialogue. Return JSON only. Do not include markdown, hidden reasoning, or professional advice claims.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
    max_tokens: 900,
  });
  const rawText = extractCloudflareText(result);
  const parsed = parseJsonObject(rawText);
  const normalized = normalizeCloudflareDialogue({ modeId, sessionRoster, parsed, roundNumber, phaseType, phaseLabel, previousSummary });
  const observerRosterCount = Array.isArray(observerRoster) ? observerRoster.length : 0;
  if (normalized.contentDiagnostics) {
    Object.assign(normalized.contentDiagnostics, {
      promptCharLength: prompt.length,
      approximateInputTokenEstimate: estimateTokenCount(prompt),
      outputCharLength: rawText.length,
      activeRosterCount: Array.isArray(sessionRoster) ? sessionRoster.length : 0,
      observerCount: observerRosterCount,
      activeRosterPromptCount: Array.isArray(sessionRoster) ? sessionRoster.length : 0,
      observerRosterPromptCount: 0,
      observerProfilesOmittedFromPrompt: observerRosterCount > 0,
      archivedSummaryIncluded: false,
      estimatedPromptTokenReduction: estimateObserverPromptTokenReduction(observerRoster),
      costOptimizationApplied: observerRosterCount > 0,
      allowedSpeakerIdsForPhase: Array.isArray(sessionRoster) ? sessionRoster.map((persona) => persona.id).filter(Boolean) : [],
      generatedSpeakerIds: normalized.dialogue.map((line) => line.speakerId),
      meetingMemoryItemCount: buildCompactMeetingMemoryItems(meetingMemory, 5).length,
      totalPhaseDurationMs: Date.now() - startedAt,
    });
  }
  return { ...normalized, modelName: model };
}

function markProviderResult(result, { requestedProvider, actualProvider, modelName }) {
  return {
    ...result,
    provider: actualProvider,
    requestedProvider,
    actualProvider,
    fallbackUsed: false,
    fallbackReason: "",
    providerErrorShort: "",
    jsonParseFailed: false,
    modelName,
    contentDiagnostics: result.contentDiagnostics || null,
    rounds: Array.isArray(result.rounds) ? result.rounds.map((round) => ({ ...round, provider: actualProvider })) : result.rounds,
  };
}

function buildCloudflareDialoguePrompt({ modeLabel, sessionRoster, userQuestion, roundNumber, phaseType, phaseLabel, previousSummary, meetingMemory, userIntervention, provider = "cloudflare", retryReason = "" }) {
  const personaLines = sessionRoster
    .map((persona) => `- ${persona.id}: ${persona.englishName || persona.name}${persona.name && persona.name !== persona.englishName ? ` / ${persona.name}` : ""} — ${persona.role}`)
    .join("\n");
  const compactMemory = meetingMemory ? JSON.stringify(meetingMemory).slice(0, 900) : "{}";

  const openAiSpecificRules = provider === "openai" ? `
OpenAI content requirements:
- This is a real PDC council phase for the user's specific question, not a persona demo.
- Do not output generic role descriptions.
- Do not output template statements.
- Do not say what the role "would generally do".
- Every statement must directly address the actual user question.
- Every statement must mention the concrete topic, numbers, object, or trade-off from the user's question.
- If the user question is Chinese, all dialogue must be Chinese.
- If the user question is English, all dialogue must be English.
- Reuse the exact decision topic and concrete nouns from the user's question where natural.
- For example, if the user asks "我月入3000买一个30000的车还是100000的车", every statement must discuss monthly income 3000, a 30000 vs 100000 car, affordability, debt risk, opportunity cost, emotional desire, social pressure, timing, or sustainability.
- If retry reason is present, correct it explicitly by making every member's line question-specific.
${retryReason ? `Retry reason: ${retryReason}` : ""}
` : "";

  return `You are continuing an existing PDC council discussion.
Do not restart from zero.
Use the previous Blue Whale Summary and meeting memory.
If user intervention is provided, prioritize it.
Each council member must either update their position, respond to a previous tension, challenge a prior view, or move the discussion closer to a decision.
Match the output language to the user question or user intervention. If either is Chinese, output Chinese. If both are English, output English.
Avoid generic standalone answers. Avoid repeating the same opening views. Make each statement specific to the user's question and the current phase.
${openAiSpecificRules}

Generate short visible PDC Council Room dialogue for the table.

Decision question:
${userQuestion}

Mode:
${modeLabel}

Phase:
${phaseLabel}

Phase rule:
${phaseType === "A" ? "A = Position Update. Every statement must state or update a concrete position about this exact question. Do not include votes. Do not write a generic role line." : "B = Voting & Pressure Check. This is not a discussion round. Do not restate full positions. Cast one contribution vote and one concern vote with short reasons; dialogue text should be one short voting rationale sentence."}

Previous Blue Whale Summary:
${previousSummary || "No previous summary yet."}

Compact meeting memory:
${compactMemory}

User intervention:
${userIntervention || "No extra user guidance."}

Council members:
${personaLines}

Return JSON only with this simple shape:
{
  "dialogue": [
    {
      "speakerId": "persona-id",
      "text": "one short sentence",
      "targetSpeakerId": "optional-persona-id",
      "stanceType": "position/challenge/build/clarify"
    }
  ],
  "blueWhaleSummary": {
    "text": "max two short sentences",
    "convergenceLevel": "low",
    "shouldConsiderStopping": false,
    "nextFocus": "short next focus"
  },
  "votes": [
    {
      "speakerId": "speaker-persona-id",
      "contributionTargetId": "most-useful-persona-id",
      "concernTargetId": "most-pressured-persona-id",
      "contributionReason": "short reason",
      "concernReason": "short reason"
    }
  ]
}

Rules:
- Include one line for each listed council member if possible.
- Each dialogue text must be one short sentence.
- Follow the phase rule exactly.
- If user intervention is provided, prioritize it.
- Statements must continue from previous summary and compact meeting memory.
- You are simulating a structured council meeting.
- Do not write one unified answer split across names.
- Each council member must speak as an independent participant with their own priority, bias, and role responsibility.
- Each member must make a distinct point and avoid repeating another member.
- Each member should support, challenge, clarify, build on, or update a previous view.
- For Phase A, each member should state or update their position, mention who they agree or disagree with when useful, and note whether their stance changed.
- For Phase B, each member must challenge or respond to a named perspective; at least 5 of the 9 members must explicitly mention another member by name.
- For Phase B, every line should use targetSpeakerId when the response clearly addresses another member.
- Phase A must return an empty votes array.
- Phase B should include one vote row per speaker if possible, using all listed speakers as voters when possible.
- contributionTargetId selects the most useful contribution in this phase.
- concernTargetId selects the perspective that needs most pressure or temporary observer status for decision clarity.
- Do not let everyone answer the original question independently; the phase should feel like they heard each other.
- Blue Whale summary must be at most two short sentences.
- Blue Whale must summarize meeting dynamics: strongest disagreement, who challenged whom, influence shift, unresolved question, convergence, and next focus.
- convergenceLevel must be low, medium, or high.
- Blue Whale may suggest stopping but must not force stopping.
- Keep the tone calm, professional, and exploratory.
- Do not produce a final memo.
- Do not expose hidden reasoning.
- Do not use markdown.`;
}

function buildOpenAiDialoguePrompt({ modeLabel, sessionRoster, observerRoster = [], userQuestion, roundNumber, phaseType, phaseLabel, previousSummary, meetingMemory, userIntervention, retryReason = "" }) {
  const activeRoster = sessionRoster.map((persona) => ({
    speakerId: persona.id,
    displayName: persona.displayName || persona.englishName || persona.name || "",
    name: persona.englishName || persona.name || "",
    chineseName: persona.name && persona.name !== persona.englishName ? persona.name : "",
    role: persona.role || "",
    responsibility: normalizeShortText(persona.responsibility || persona.statement || persona.role, 90),
  }));
  const compactMemoryItems = buildCompactMeetingMemoryItems(meetingMemory, 5);
  const memberStateSummaries = buildCompactMemberStateSummaries(meetingMemory, sessionRoster);
  const summaryLimit = containsCjk(previousSummary) ? 300 : 500;
  const concisePreviousSummary = normalizeShortText(previousSummary, summaryLimit);
  const languageRule = containsCjk(`${userQuestion} ${userIntervention}`) ? "Output Chinese." : "Output English.";
  const isOpeningPhase = Number(roundNumber) === 1 && String(phaseType).toUpperCase() === "A";
  const isBPhase = String(phaseType).toUpperCase() === "B";
  const phaseRule = isBPhase
    ? "B phase: Voting & Pressure Check only. This is not a discussion round. Do not restate full positions. Each active member casts one contribution vote and one concern vote with short reasons; text must be one short sentence summarizing only the voting rationale."
    : "A phase: each statement is a concrete position update on the user's decision. Do not vote. Do not archive. targetSpeakerId should usually be null unless a concise agreement/disagreement is essential.";
  return `PDC live council phase. Use only the compact context below.
${languageRule}

Decision question:
${normalizeShortText(userQuestion, 1200)}

Mode:
${modeLabel}

Current phase:
${phaseLabel || `Round ${roundNumber}${phaseType}`}

Active roster:
${JSON.stringify(activeRoster)}

Previous Blue Whale summary:
${concisePreviousSummary || "None."}

Compact meeting memory, max 5 items:
${compactMemoryItems.length ? compactMemoryItems.map((item) => `- ${item}`).join("\n") : "None."}

Compact member state summaries:
${memberStateSummaries.length ? JSON.stringify(memberStateSummaries) : "None yet; this may be the opening phase."}

Active user conditions (apply all of them, disregarding earlier conditions missing from this list):
${userIntervention || "None."}

Instructions:
- This is a real PDC council phase for the exact user question.
- Every statement must directly mention the user's topic or a concrete derived issue.
- Use supplied facts as evidence. Label any new numerical estimate, time allocation or capacity assumption as a proposed test threshold or unverified assumption; never present it as an established fact.
- Every active council member must speak exactly once.
- Use each current roster displayName when referring to council members in all visible text, summaries, memory and vote reasons. speakerId values are metadata only; never write them in prose or infer old person names from them.
- Chinese statements should usually be around 80-140 Chinese characters per member.
- English statements should usually be around 45-80 words per member.
- Later phases may be longer when needed, but hard maximums are 180 Chinese characters or 100 English words per member.
- Use at most 2-3 short sentences per member.
- Include a core judgment, brief reason or implication, and optionally one condition, warning, or next step.
- Do not make statements slogan-like or paragraph-length.
- No decorative role-play language.
- No generic motivational advice.
- Avoid generic role descriptions and template lines.
- Avoid repetitive phrases such as 我的立场是, 立场未变, 立场调整, 从模糊变为 unless truly needed.
- ${phaseRule}
- ${isOpeningPhase ? "Round 1A may introduce mostly independent initial positions." : "This is not Round 1A: each member must answer what they are adding or changing compared with the previous phase."}
- ${isOpeningPhase ? "Do not force cross-member collision yet." : "Each member must consider their compact previous stance, at least one other active member's previous view, and the current Blue Whale summary."}
- ${isBPhase ? "This is not a discussion round. Do not restate your full position. Do not produce long statements. Only cast one contribution vote and one concern vote with short reasons." : "A phase targetSpeakerId should usually be null; this phase is for current stance, changed view, and evidence or condition needed next."}
- ${isBPhase ? "The purpose is to identify the most valuable contribution and the perspective needing pressure/archive." : "A phase should include current stance, what changed since the previous round, and one condition, evidence, boundary, or next requirement."}
- ${isBPhase ? "visibleStatements.text must be one sentence max and should read like a compact voting rationale, not a viewpoint paragraph." : "Do not include contributionVoteGiven or concernVoteGiven in memberHistoryPatch for A phases; use null."}
- ${isBPhase ? "Use memberHistoryPatch.contributionVoteGiven and memberHistoryPatch.concernVoteGiven for the two vote targets. Use stanceShift as the short contribution vote reason and historyNote as the short concern vote reason." : "A phase should update member current stance and Perspective Trail."}
- ${isOpeningPhase ? "Statements can establish roles and first judgments." : "Members should challenge, respond, build, clarify, revise, narrow, or add a concrete metric, threshold, experiment, decision rule, or unresolved tension."}
- ${isBPhase ? "For B phase, stance may repeat the previous stance briefly or be empty, and stanceShift/historyNote should be vote reasons only." : isOpeningPhase ? "stanceShift/historyNote may be short setup notes." : "memberHistoryPatch.stanceShift or historyNote should briefly state what changed from that member's previous view, without duplicating the statement text."}
- Later phases must not repeat the same advice in different words. Use compact member summaries to avoid repeating each member's own previous warning, condition, or recommendation.
- If targetSpeakerId is present, the statement text must name or clearly reference that target's idea.
- Observer/archived members are context only for final recap; do not target them in normal phases.
- visibleStatements must contain exactly one item for every active roster speakerId, no more and no fewer.
- speakerId must be one of the active roster speakerId values only.
- targetSpeakerId must be null unless it is one of the active roster speakerId values.
- Do not generate statements, challenges, votes, or hidden reasoning for observer/archived members.
- Blue Whale Summary must mention strongest disagreement, whose view influenced whom, what became more concrete this round, and the next unresolved tension.
- memberHistoryPatch must contain one item for every active roster speakerId.
${retryReason ? `- Retry correction: ${retryReason}` : ""}

Return structured JSON only:
{
  "visibleStatements": [
    { "speakerId": "active-speaker-id", "statementType": "position/challenge/response/risk/opportunity/reflection", "targetSpeakerId": null, "text": "direct decision statement" }
  ],
  "blueWhaleSummary": { "text": "", "whatChanged": "", "coreTension": "", "strongestSignal": "", "nextRoundFocus": "" },
  "meetingMemoryPatch": {
    "decisionFrame": null,
    "coreTension": null,
    "strongestArguments": [],
    "risksToWatch": [],
    "opportunitiesToKeep": [],
    "emotionalSignals": [],
    "openQuestions": [],
    "nextRoundFocus": null
  },
  "memberHistoryPatch": [
    { "speakerId": "active-speaker-id", "roundLabel": "${phaseLabel || `Round ${roundNumber}${phaseType}`}", "phaseLabel": "${phaseLabel || `Round ${roundNumber}${phaseType}`}", "stance": "", "stanceShift": "", "historyNote": "", "visibleStatementId": null, "challengedSpeakerId": null, "challengedBySpeakerIds": [], "contributionVoteGiven": null, "concernVoteGiven": null }
  ]
}`;
}

function buildCompactMeetingMemoryItems(meetingMemory, maxItems = 5) {
  if (!meetingMemory || typeof meetingMemory !== "object") return [];
  const items = [];
  const push = (value) => {
    const text = normalizeShortText(value, 120);
    if (text && !items.includes(text)) items.push(text);
  };
  push(meetingMemory.compactSummary);
  push(meetingMemory.mainTension);
  if (meetingMemory.compactMemory && typeof meetingMemory.compactMemory === "object") {
    push(meetingMemory.compactMemory.mainTension);
    push(meetingMemory.compactMemory.strongestDisagreement);
    push(meetingMemory.compactMemory.whatChangedThisPhase);
    push(meetingMemory.compactMemory.whatNextPhaseShouldExamine);
  }
  ["activeTensions", "strongestViews", "openQuestions", "convergenceSignals", "activeDisagreements"].forEach((key) => {
    if (Array.isArray(meetingMemory[key])) meetingMemory[key].forEach(push);
  });
  return items.slice(0, maxItems);
}

function buildCompactMemberStateSummaries(meetingMemory, sessionRoster) {
  const allowedIds = new Set((Array.isArray(sessionRoster) ? sessionRoster : []).map((persona) => persona.id).filter(Boolean));
  const rows = Array.isArray(meetingMemory?.memberStateSummaries) ? meetingMemory.memberStateSummaries : [];
  return rows
    .map((row) => ({
      speakerId: normalizeShortText(row?.speakerId, 80),
      currentStance: normalizeShortText(row?.currentStance, 120),
      latestStatementSummary: normalizeShortText(row?.latestStatementSummary, 140),
      latestTargetSummary: normalizeShortText(row?.latestTargetSummary, 120),
      unresolvedTension: normalizeShortText(row?.unresolvedTension, 120),
    }))
    .filter((row) => allowedIds.has(row.speakerId))
    .slice(0, Math.max(0, allowedIds.size));
}

function resolveOpenAiPhaseMaxOutputTokens(env = {}, phaseType = "A") {
  const diagnosticTokens = Number(env?.PDC_DIAGNOSTIC_PHASE_MAX_OUTPUT_TOKENS);
  if (env?.PDC_LATENCY_DIAGNOSTIC === "true" && Number.isFinite(diagnosticTokens) && diagnosticTokens > openAiPhaseMaxOutputTokens) {
    return Math.min(Math.floor(diagnosticTokens), 8000);
  }
  if (String(phaseType).toUpperCase() === "B") return openAiBPhaseMaxOutputTokens;
  return openAiPhaseMaxOutputTokens;
}

function createOpenAiPhasePromptDiagnostics({ prompt, sessionRoster, observerRoster, meetingMemory, maxOutputTokens = openAiPhaseMaxOutputTokens }) {
  const activeRosterPromptCount = Array.isArray(sessionRoster) ? sessionRoster.length : 0;
  const observerRosterCount = Array.isArray(observerRoster) ? observerRoster.length : 0;
  const archivedSummaries = buildArchivedObserverSummaries(observerRoster);
  const estimatedPromptTokenReduction = estimateObserverPromptTokenReduction(observerRoster);
  return {
    promptCharLength: prompt.length,
    approximateInputTokenEstimate: estimateTokenCount(prompt),
    outputCharLength: 0,
    activeRosterCount: activeRosterPromptCount,
    observerCount: observerRosterCount,
    activeRosterPromptCount,
    observerRosterPromptCount: 0,
    observerProfilesOmittedFromPrompt: observerRosterCount > 0,
    archivedSummaryIncluded: archivedSummaries.length > 0,
    frozenObserverCount: archivedSummaries.length,
    observerHistoryUpdateBlockedCount: observerRosterCount,
    observerCurrentStanceUpdateBlockedCount: observerRosterCount,
    archivedObserverSummaryCharLength: JSON.stringify(archivedSummaries).length,
    activeMemberSummaryCount: buildCompactMemberStateSummaries(meetingMemory, sessionRoster).length,
    observerFullTrailIncludedInPrompt: false,
    estimatedPromptTokenReduction,
    costOptimizationApplied: observerRosterCount > 0,
    meetingMemoryItemCount: buildCompactMeetingMemoryItems(meetingMemory, 5).length,
    phaseMaxOutputTokens: maxOutputTokens,
    retryMaxOutputTokens: openAiPhaseRetryMaxOutputTokens,
    allowedSpeakerIdsForPhase: Array.isArray(sessionRoster) ? sessionRoster.map((persona) => persona.id).filter(Boolean) : [],
    maxNormalRound: 5,
    openAiDurationMs: 0,
    retryDurationMs: 0,
    totalPhaseDurationMs: 0,
  };
}

function estimateObserverPromptTokenReduction(observerRoster) {
  if (!Array.isArray(observerRoster) || !observerRoster.length) return 0;
  const omittedProfileText = JSON.stringify(observerRoster.map((persona) => ({
    speakerId: persona.id,
    name: persona.englishName || persona.name || "",
    chineseName: persona.name && persona.name !== persona.englishName ? persona.name : "",
    role: persona.role || "",
    responsibility: persona.responsibility || "",
    statement: persona.statement || "",
    archivedReason: persona.archivedReason || persona.reason || "",
    lastContribution: persona.lastContribution || "",
  })));
  return estimateTokenCount(omittedProfileText);
}

function applyPhaseDiagnosticAliases(diagnostics) {
  diagnostics.phaseOpenAiDurationMs = diagnostics.openAiDurationMs || 0;
  diagnostics.phaseRetryDurationMs = diagnostics.retryDurationMs || 0;
  diagnostics.phaseTotalDurationMs = diagnostics.totalPhaseDurationMs || 0;
  return diagnostics;
}

function estimateTokenCount(value) {
  return Math.ceil(String(value || "").length / 4);
}

function containsCjk(value) {
  return /[\u3400-\u9fff]/.test(String(value || ""));
}

function extractCloudflareText(result) {
  if (!result) return "";
  if (typeof result === "string") return result;
  if (typeof result.response === "string") return result.response;
  if (typeof result.result === "string") return result.result;
  if (Array.isArray(result.response)) return result.response.join("\n");
  return JSON.stringify(result);
}

function getOpenAiModel(env = {}) {
  return String(env.OPENAI_MODEL || defaultOpenAiModel).trim() || defaultOpenAiModel;
}

function getPdcPhaseModel(env = {}, tierInfo = null, provider = "openai") {
  return resolvePdcModels(tierInfo?.effectiveTier, { ...env, PDC_DIALOGUE_PROVIDER: provider }).phaseModel;
}

function getPdcFinalModel(env = {}, tierInfo = null, provider = "openai") {
  return resolvePdcModels(tierInfo?.effectiveTier, { ...env, PDC_DIALOGUE_PROVIDER: provider }).finalModel;
}

function getAdvancedAuditModel(env = {}) {
  return String(env?.PDC_ADVANCED_AUDIT_MODEL || "gpt-5.5").trim() || "gpt-5.5";
}

async function callOpenAiJson({ env, model, instructions, prompt, schemaName, schema, maxOutputTokens, diagnostics = null, durationKey = "openAiDurationMs", structuredOnly = false }) {
  if (typeof env?.astraGenerate === "function") {
    return env.astraGenerate({ model, instructions, prompt, schemaName, schema, maxOutputTokens, diagnostics, durationKey });
  }
  const apiKey = String(env?.OPENAI_API_KEY || "").trim();
  if (!apiKey) throw new Error("missing OPENAI_API_KEY");
  const startedAt = Date.now();
  const includeSafeResponseDiagnostics = env?.PDC_LATENCY_DIAGNOSTIC === "true";
  if (diagnostics) {
    diagnostics.promptCharLength = diagnostics.promptCharLength || prompt.length;
    diagnostics.approximateInputTokenEstimate = diagnostics.approximateInputTokenEstimate || estimateTokenCount(`${instructions}\n${prompt}`);
    diagnostics.schemaName = schemaName;
    diagnostics.strict = true;
    diagnostics.maxOutputTokens = maxOutputTokens;
  }
  const response = await fetch(openAiResponsesEndpoint, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      instructions,
      input: prompt,
      store: false,
      max_output_tokens: maxOutputTokens,
      text: {
        format: {
          type: "json_schema",
          name: schemaName,
          strict: true,
          schema,
        },
      },
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (diagnostics && includeSafeResponseDiagnostics) {
    diagnostics.openAiHttpStatus = response.status;
    diagnostics.openAiResponseStatus = normalizeShortText(payload?.status || `http_${response.status}`, 80);
    diagnostics.openAiIncompleteReason = normalizeShortText(getOpenAiIncompleteReason(payload), 120);
  }
  if (!response.ok) {
    const message = normalizeShortText(payload?.error?.message || `OpenAI HTTP ${response.status}`, 220);
    throw attachPdcDiagnostics(new Error(message || `OpenAI HTTP ${response.status}`), diagnostics);
  }
  let text = "";
  try {
    text = extractOpenAiText(payload);
  } catch (error) {
    throw attachPdcDiagnostics(error, diagnostics);
  }
  if (diagnostics) {
    diagnostics[durationKey] = Date.now() - startedAt;
    diagnostics.outputCharLength = text.length;
    if (includeSafeResponseDiagnostics) {
      diagnostics.openAiOutputTextLength = text.length;
      diagnostics.openAiRawTextFirst200 = sanitizeDiagnosticSnippet(text);
    }
  }
  try {
    return structuredOnly ? parseStrictStructuredJson(text) : parseJsonObject(text);
  } catch (error) {
    throw attachPdcDiagnostics(error, diagnostics);
  }
}

async function callOpenAiJsonWithRetry({ env, model, instructions, prompt, schemaName, schema, maxOutputTokens, retryMaxOutputTokens, retryInstructions, diagnostics = null, structuredOnly = false }) {
  try {
    return await callOpenAiJson({ env, model, instructions, prompt, schemaName, schema, maxOutputTokens, diagnostics, structuredOnly });
  } catch (error) {
    if (!isJsonParseError(error)) throw error;
    const retryPrompt = `${prompt}

JSON repair retry:
${retryInstructions || "Return only one complete valid JSON object for the schema. No markdown or extra text."}`;
    try {
      if (diagnostics) diagnostics.jsonRepairRetryUsed = true;
      return await callOpenAiJson({
        env,
        model,
        instructions: `${instructions} ${retryInstructions || "Return only valid JSON."}`,
        prompt: retryPrompt,
        schemaName,
        schema,
        maxOutputTokens: retryMaxOutputTokens || maxOutputTokens,
        diagnostics,
        durationKey: "jsonRepairRetryDurationMs",
        structuredOnly,
      });
    } catch (retryError) {
      if (isJsonParseError(retryError)) {
        retryError.message = `OpenAI JSON retry failed: ${retryError.message}`;
      }
      throw retryError;
    }
  }
}

function isJsonParseError(error) {
  return /json|expected|unexpected|unterminated|parse|position|missing output_text/i.test(String(error?.message || ""));
}

function extractOpenAiText(payload) {
  if (!payload) return "";
  if (typeof payload.output_text === "string") return payload.output_text;
  const output = Array.isArray(payload.output) ? payload.output : [];
  const parts = [];
  output.forEach((item) => {
    const content = Array.isArray(item?.content) ? item.content : [];
    content.forEach((part) => {
      if (typeof part?.text === "string") parts.push(part.text);
      if (typeof part?.output_text === "string") parts.push(part.output_text);
    });
  });
  const text = parts.join("\n").trim();
  if (text) return text;
  throw new Error("OpenAI response missing output_text");
}

function getOpenAiIncompleteReason(payload) {
  if (!payload || typeof payload !== "object") return "";
  const direct = payload.incomplete_details?.reason || payload.error?.code || payload.error?.type || "";
  if (direct) return direct;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    const reason = item?.incomplete_details?.reason || item?.status_details?.reason || "";
    if (reason) return reason;
  }
  return "";
}

function sanitizeDiagnosticSnippet(value) {
  return normalizeShortText(String(value || "").replace(/Bearer\s+[A-Za-z0-9._~-]+/g, "Bearer [redacted]"), 200);
}

function attachPdcDiagnostics(error, diagnostics) {
  if (diagnostics && typeof diagnostics === "object") {
    error.pdcDiagnostics = { ...diagnostics };
  }
  return error;
}

function parseJsonObject(value) {
  const text = String(value || "").trim();
  if (!text) throw new Error("Empty dialogue response");
  try {
    return JSON.parse(text);
  } catch {
    const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      // continue to extracting the largest JSON-looking object
    }
    const match = cleaned.match(/\{[\s\S]*\}/) || text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Dialogue response did not contain JSON");
    const candidate = match[0].replace(/,\s*([}\]])/g, "$1");
    return JSON.parse(candidate);
  }
}

function parseStrictStructuredJson(value) {
  const text = String(value || "").trim();
  if (!text) throw new Error("Empty structured OpenAI response");
  return JSON.parse(text);
}

function normalizeOpenAiStructuredPhaseDialogue({ modeId, sessionRoster, parsed, roundNumber = 1, phaseType = "A", phaseLabel = "Round 1A — Position Update", previousSummary = "", retryUsed = false, allowDuplicateSpeakerRecovery = false }) {
  const byId = new Map(sessionRoster.map((persona) => [persona.id, persona]));
  const normalizedPhaseType = String(phaseType).toUpperCase() === "B" ? "B" : "A";
  const rawStatements = Array.isArray(parsed?.visibleStatements) ? parsed.visibleStatements : [];
  const statementsBySpeaker = new Map();
  const invalidSpeakerIds = [];
  const duplicateSpeakerIds = [];
  const invalidTargetIds = [];
  const defaultStatementIds = [];
  const templateMatchedPhrases = [];

  rawStatements.forEach((line) => {
    const speakerId = normalizeShortText(line?.speakerId, 80);
    const text = normalizeShortText(line?.text, normalizedPhaseType === "B" ? 180 : 260);
    if (!byId.has(speakerId) || !text) {
      if (speakerId) invalidSpeakerIds.push(speakerId);
      return;
    }
    if (statementsBySpeaker.has(speakerId)) {
      duplicateSpeakerIds.push(speakerId);
      return;
    }
    const targetId = normalizeShortText(line?.targetSpeakerId, 80);
    if (targetId && !byId.has(targetId)) invalidTargetIds.push(targetId);
    const persona = byId.get(speakerId);
    if (isKnownDefaultStatement(text, persona)) defaultStatementIds.push(speakerId);
    templateMatchedPhrases.push(...findTemplateContentPhrases(text));
    statementsBySpeaker.set(speakerId, {
      speakerId,
      speakerName: persona.englishName || persona.name,
      speakerChineseName: persona.name && persona.name !== persona.englishName ? persona.name : "",
      speakerLocalName: persona.name && persona.name !== persona.englishName ? persona.name : "",
      role: persona.role,
      statementType: normalizeOpenAiStatementType(line?.statementType),
      stanceType: normalizeOpenAiStatementType(line?.statementType),
      targetSpeakerId: byId.has(targetId) ? targetId : "",
      targetSpeakerName: byId.has(targetId) ? (byId.get(targetId).englishName || byId.get(targetId).name) : "",
      text,
      stanceSummary: text,
      contentSource: "model",
      contributionVote: null,
      concernVote: null,
    });
  });

  const missingSpeakerIds = sessionRoster.map((persona) => persona.id).filter((speakerId) => !statementsBySpeaker.has(speakerId));
  const uniqueDuplicateSpeakerIds = Array.from(new Set(duplicateSpeakerIds));
  const validationDiagnostics = {
    missingSpeakerIds,
    invalidSpeakerIds: Array.from(new Set(invalidSpeakerIds)),
    duplicateSpeakerIds: uniqueDuplicateSpeakerIds,
    invalidTargetIds: Array.from(new Set(invalidTargetIds)),
    allActiveSpeakersPresent: missingSpeakerIds.length === 0 && statementsBySpeaker.size === sessionRoster.length,
  };
  const duplicateOnlyRecoverable = allowDuplicateSpeakerRecovery
    && validationDiagnostics.allActiveSpeakersPresent
    && uniqueDuplicateSpeakerIds.length > 0
    && validationDiagnostics.invalidSpeakerIds.length === 0
    && validationDiagnostics.invalidTargetIds.length === 0;
  if (!duplicateOnlyRecoverable && (validationDiagnostics.invalidSpeakerIds.length || uniqueDuplicateSpeakerIds.length || validationDiagnostics.invalidTargetIds.length || missingSpeakerIds.length || statementsBySpeaker.size !== sessionRoster.length)) {
    const error = new Error(`OpenAI structured phase response missing exact active roster statements: missing=${missingSpeakerIds.join(",") || "none"} invalid=${validationDiagnostics.invalidSpeakerIds.join(",") || "none"} duplicate=${uniqueDuplicateSpeakerIds.join(",") || "none"} invalidTargets=${validationDiagnostics.invalidTargetIds.join(",") || "none"}`);
    error.pdcValidationType = "openai_phase_roster";
    error.pdcDiagnostics = validationDiagnostics;
    throw error;
  }

  const dialogue = sessionRoster.map((persona) => statementsBySpeaker.get(persona.id)).filter(Boolean);
  if (normalizedPhaseType === "B") validateStructuredBPhaseVotes(parsed?.memberHistoryPatch, byId);
  const dialogueWithHistoryVotes = applyMemberHistoryVotes(dialogue, parsed?.memberHistoryPatch, byId);
  const dialogueWithVotes = normalizedPhaseType === "B"
    ? dialogueWithHistoryVotes
    : dialogueWithHistoryVotes.map((line) => ({ ...line, contributionVote: null, concernVote: null }));
  const voteSummary = normalizedPhaseType === "B" ? aggregateVoteSummary({ dialogue: dialogueWithVotes, personas: sessionRoster }) : null;
  const rosterUpdate = normalizedPhaseType === "B" && Number(roundNumber) < 5 ? buildRosterUpdate(voteSummary) : { shouldArchivePerspective: false, reason: normalizedPhaseType === "B" ? "Final voting phase closes without another observer transition." : "Position update phase only." };
  const summary = parsed?.blueWhaleSummary && typeof parsed.blueWhaleSummary === "object" ? parsed.blueWhaleSummary : {};
  const memoryPatch = parsed?.meetingMemoryPatch && typeof parsed.meetingMemoryPatch === "object" ? parsed.meetingMemoryPatch : {};
  const currentRoundLabel = phaseLabel || `Round ${roundNumber}${normalizedPhaseType}`;
  const blueWhaleSummary = {
    title: "Blue Whale Summary",
    text: requireLivePhaseSummary(summary.text, 320),
    contentSource: "model",
    strongestDisagreement: normalizeShortText(summary.coreTension, 200),
    influenceShift: normalizeShortText(summary.whatChanged, 200),
    unresolvedQuestion: normalizeShortText(summary.nextRoundFocus, 200),
    convergenceLevel: "medium",
    shouldConsiderStopping: false,
    suggestedReasonToStop: "",
    nextFocus: normalizeShortText(summary.nextRoundFocus, 200),
    compactMemory: {
      mainTension: normalizeShortText(summary.coreTension || memoryPatch.coreTension, 180),
      strongestDisagreement: normalizeShortText(summary.strongestSignal, 180),
      whatChangedThisPhase: normalizeShortText(summary.whatChanged, 180),
      whatNextPhaseShouldExamine: normalizeShortText(summary.nextRoundFocus || memoryPatch.nextRoundFocus, 180),
    },
  };
  const meetingMemory = {
    phaseHistorySummary: normalizeShortText(summary.text, 300),
    compactSummary: normalizeShortText(`${summary.whatChanged || ""} ${summary.coreTension || ""} ${summary.nextRoundFocus || ""}`, 300),
    mainTension: normalizeShortText(memoryPatch.coreTension || summary.coreTension, 180),
    activeDisagreements: normalizeShortList(memoryPatch.risksToWatch, 6),
    convergenceLevel: "medium",
    memberStates: normalizeStructuredMemberHistory(parsed?.memberHistoryPatch, sessionRoster),
    activeTensions: normalizeShortList([memoryPatch.coreTension, summary.coreTension], 5),
    strongestViews: normalizeShortList(memoryPatch.strongestArguments, 6),
    openQuestions: normalizeShortList(memoryPatch.openQuestions, 6),
    convergenceSignals: normalizeShortList([summary.strongestSignal, ...(Array.isArray(memoryPatch.opportunitiesToKeep) ? memoryPatch.opportunitiesToKeep : [])], 6),
  };
  const validTargetSpeakerCount = dialogueWithVotes.filter((line) => line.targetSpeakerId && byId.has(line.targetSpeakerId)).length;
  const minimumTargetSpeakerCount = shouldRequireCrossMemberTargets(roundNumber, normalizedPhaseType)
    ? Math.ceil(sessionRoster.length * 0.7)
    : 0;
  const crossMemberTargetCountBelowMinimum = minimumTargetSpeakerCount > 0 && validTargetSpeakerCount < minimumTargetSpeakerCount;
  const bPhaseStats = normalizedPhaseType === "B" ? buildBPhaseDiagnostics(dialogueWithVotes) : {
    bPhaseVotingOnlyMode: false,
    bPhaseAverageTextLength: 0,
    bPhaseVoteReasonCoverage: 0,
    bPhaseLongStatementFilteredCount: 0,
    bPhaseMissingVoteCount: 0,
    aPhaseVoteLeakDetected: dialogueWithVotes.some((line) => line.contributionVote || line.concernVote),
  };

  return {
    provider: "openai",
    requestedProvider: "openai",
    actualProvider: "openai",
    fallbackUsed: false,
    fallbackReason: "",
    providerErrorShort: "",
    jsonParseFailed: false,
    modelName: "",
    modeId,
    roundNumber,
    phaseType: normalizedPhaseType,
    phaseLabel: currentRoundLabel,
    previousSummary,
    currentRoundLabel,
    dialogue: dialogueWithVotes,
    rounds: [{
      id: `round-${roundNumber}${normalizedPhaseType.toLowerCase()}`,
      label: currentRoundLabel,
      phaseLabel: currentRoundLabel,
      roundNumber,
      phaseType: normalizedPhaseType,
      previousSummary,
      dialogue: dialogueWithVotes,
      voteSummary,
      rosterUpdate,
      blueWhaleSummary,
      meetingMemory,
      canContinue: true,
      canStopAndSummarize: true,
    }],
    blueWhaleSummary,
    meetingMemory,
    canContinue: true,
    canStopAndSummarize: true,
    contentDiagnostics: {
      provider: "openai",
      schemaName: "pdc_phase_dialogue",
      strict: true,
      modelStatementCount: rawStatements.length,
      normalizedStatementCount: dialogueWithVotes.length,
      visibleStatementCount: dialogueWithVotes.length,
      totalStatementCount: dialogueWithVotes.length,
      duplicateSpeakerIds: uniqueDuplicateSpeakerIds,
      missingSpeakerIds,
      invalidSpeakerIds: validationDiagnostics.invalidSpeakerIds,
      invalidTargetIds: validationDiagnostics.invalidTargetIds,
      ...bPhaseStats,
      structuredOutputRepairAttempted: false,
      structuredOutputRepairSucceeded: false,
      duplicateSpeakerRecoveryUsed: duplicateOnlyRecoverable,
      validTargetSpeakerCount,
      minimumTargetSpeakerCount,
      crossMemberTargetCountBelowMinimum,
      allowedSpeakerIdsForPhase: sessionRoster.map((persona) => persona.id).filter(Boolean),
      generatedSpeakerIds: dialogueWithVotes.map((line) => line.speakerId),
      defaultStatementsInjected: false,
      defaultStatementSpeakerIds: [],
      defaultTemplateMatched: defaultStatementIds.length > 0,
      defaultTemplateMatchedSpeakerIds: Array.from(new Set(defaultStatementIds)),
      templateContentDetected: templateMatchedPhrases.length > 0,
      templateMatchedPhrases: Array.from(new Set(templateMatchedPhrases)),
      contentQualityRetryUsed: retryUsed,
      openAiDurationMs: 0,
      retryDurationMs: 0,
      totalPhaseDurationMs: 0,
      retryUsed,
    },
  };
}

function normalizeOpenAiStatementType(value) {
  const statementType = String(value || "").toLowerCase();
  if (statementType === "build") return "build";
  if (statementType === "clarify") return "clarify";
  if (statementType === "challenge") return "challenge";
  if (statementType === "response") return "response";
  if (statementType === "risk") return "clarify";
  if (statementType === "opportunity") return "build";
  if (statementType === "reflection") return "update";
  return "position";
}

function buildBPhaseDiagnostics(dialogue, isBPhase = true) {
  const rows = Array.isArray(dialogue) ? dialogue : [];
  const totalTextLength = rows.reduce((sum, line) => sum + String(line?.text || "").length, 0);
  const voteReasonSlots = rows.length * 2;
  const voteReasonFilled = rows.reduce((sum, line) => sum
    + (line?.contributionVote?.reason ? 1 : 0)
    + (line?.concernVote?.reason ? 1 : 0), 0);
  const missingVoteCount = rows.reduce((sum, line) => sum
    + (line?.contributionVote?.targetSpeakerId ? 0 : 1)
    + (line?.concernVote?.targetSpeakerId ? 0 : 1), 0);
  return {
    bPhaseVotingOnlyMode: isBPhase === true,
    bPhaseAverageTextLength: rows.length ? Math.round(totalTextLength / rows.length) : 0,
    bPhaseVoteReasonCoverage: voteReasonSlots ? Number((voteReasonFilled / voteReasonSlots).toFixed(2)) : 0,
    bPhaseLongStatementFilteredCount: rows.filter((line) => String(line?.text || "").length > 180).length,
    bPhaseMissingVoteCount: missingVoteCount,
    aPhaseVoteLeakDetected: false,
  };
}

function applyMemberHistoryVotes(dialogue, memberHistoryPatch, byId) {
  const historyBySpeaker = new Map((Array.isArray(memberHistoryPatch) ? memberHistoryPatch : []).map((row) => [normalizeShortText(row?.speakerId, 80), row]));
  return dialogue.map((line) => {
    const history = historyBySpeaker.get(line.speakerId) || {};
    const challengedTarget = byId.get(normalizeShortText(history.challengedSpeakerId, 80));
    const contributionTarget = byId.get(normalizeShortText(history.contributionVoteGiven, 80));
    const concernTarget = byId.get(normalizeShortText(history.concernVoteGiven, 80));
    return {
      ...line,
      targetSpeakerId: line.targetSpeakerId || challengedTarget?.id || "",
      targetSpeakerName: line.targetSpeakerName || (challengedTarget ? (challengedTarget.englishName || challengedTarget.name) : ""),
      stance: normalizeShortText(history.stance, 160),
      stanceShift: normalizeShortText(history.stanceShift, 180),
      historyNote: normalizeShortText(history.historyNote, 180),
      challengedSpeakerId: challengedTarget?.id || "",
      challengedBySpeakerIds: normalizeShortList(history.challengedBySpeakerIds, 4).filter((id) => byId.has(id)),
      contributionVote: contributionTarget ? {
        targetSpeakerId: contributionTarget.id,
        targetSpeakerName: contributionTarget.englishName || contributionTarget.name,
        reason: normalizeShortText(history.stanceShift, 160),
        contentSource: "model",
      } : null,
      concernVote: concernTarget ? {
        targetSpeakerId: concernTarget.id,
        targetSpeakerName: concernTarget.englishName || concernTarget.name,
        reason: normalizeShortText(history.historyNote, 160),
        contentSource: "model",
      } : null,
    };
  });
}

function validateStructuredBPhaseVotes(memberHistoryPatch, byId) {
  const rows = Array.isArray(memberHistoryPatch) ? memberHistoryPatch : [];
  const seen = new Set();
  let invalid = rows.length !== byId.size;
  for (const row of rows) {
    const speakerId = normalizeShortText(row?.speakerId, 80);
    if (!byId.has(speakerId) || seen.has(speakerId)) invalid = true;
    seen.add(speakerId);
    const contributionTarget = normalizeShortText(row?.contributionVoteGiven, 80);
    const concernTarget = normalizeShortText(row?.concernVoteGiven, 80);
    if (!byId.has(contributionTarget) || !byId.has(concernTarget)
      || typeof row?.stanceShift !== "string" || !row.stanceShift.trim()
      || typeof row?.historyNote !== "string" || !row.historyNote.trim()) invalid = true;
  }
  if ([...byId.keys()].some((speakerId) => !seen.has(speakerId))) invalid = true;
  if (invalid) {
    const error = pdcProviderError("MODEL_INVALID_RESPONSE", 502);
    error.pdcValidationType = "openai_phase_votes";
    error.pdcDiagnostics = { voteValidationFailed: true };
    throw error;
  }
}

function shouldRequireCrossMemberTargets(roundNumber, phaseType) {
  return false;
}

function normalizeStructuredMemberHistory(memberHistoryPatch, sessionRoster) {
  const historyBySpeaker = new Map((Array.isArray(memberHistoryPatch) ? memberHistoryPatch : []).map((row) => [normalizeShortText(row?.speakerId, 80), row]));
  return Object.fromEntries(sessionRoster.map((persona) => {
    const row = historyBySpeaker.get(persona.id) || {};
    return [persona.id, {
      stance: normalizeShortText(row.stance, 160),
      influence: normalizeShortText(row.stanceShift, 120),
      supportReceived: [],
      challenges: normalizeShortList(row.challengedBySpeakerIds, 4),
    }];
  }));
}

function normalizeCloudflareDialogue({ modeId, sessionRoster, parsed, roundNumber = 1, phaseType = "A", phaseLabel = "Round 1A — Position Update", previousSummary = "", sourceProvider = "cloudflare", retryUsed = false }) {
  const byId = new Map(sessionRoster.map((persona) => [persona.id, persona]));
  const rawLines = Array.isArray(parsed?.dialogue) ? parsed.dialogue : [];
  const simpleVotesBySpeaker = buildSimpleVotesBySpeaker(parsed?.votes, byId);
  const defaultStatementIds = [];
  const templateMatchedPhrases = [];
  const normalizedLines = rawLines
    .map((line) => {
      const persona = byId.get(String(line?.speakerId || "").trim());
      const text = normalizeShortText(line?.text, 180);
      if (!persona || !text) return null;
      if (isKnownDefaultStatement(text, persona)) defaultStatementIds.push(persona.id);
      templateMatchedPhrases.push(...findTemplateContentPhrases(text));
      const simpleVote = simpleVotesBySpeaker.get(persona.id) || {};
      return {
        speakerId: persona.id,
        speakerName: persona.englishName || persona.name,
        speakerChineseName: persona.name && persona.name !== persona.englishName ? persona.name : "",
        speakerLocalName: persona.name && persona.name !== persona.englishName ? persona.name : "",
        role: persona.role,
        stanceType: normalizeStanceType(line?.stanceType),
        targetSpeakerId: byId.has(String(line?.targetSpeakerId || "").trim()) ? String(line.targetSpeakerId).trim() : "",
        targetSpeakerName: normalizeShortText(line?.targetSpeakerName, 80),
        text,
        stanceSummary: normalizeShortText(line?.stanceSummary, 160) || text,
        contentSource: "model",
        contributionVote: normalizeVote(line?.contributionVote, byId) || simpleVote.contributionVote || null,
        concernVote: normalizeVote(line?.concernVote, byId) || simpleVote.concernVote || null,
      };
    })
    .filter(Boolean);

  const missingPersonas = sessionRoster
    .filter((persona) => !normalizedLines.some((line) => line.speakerId === persona.id))
    .slice(0, Math.max(0, 9 - normalizedLines.length));
  const missingLines = missingPersonas
    .slice(0, Math.max(0, 9 - normalizedLines.length))
    .map((persona) => ({
      speakerId: persona.id,
      speakerName: persona.englishName || persona.name,
      speakerChineseName: persona.name && persona.name !== persona.englishName ? persona.name : "",
      speakerLocalName: persona.name && persona.name !== persona.englishName ? persona.name : "",
      role: persona.role,
      stanceType: "update",
      targetSpeakerId: "",
      targetSpeakerName: "",
      text: normalizeShortText(persona.statement, 180),
      stanceSummary: normalizeShortText(persona.statement, 160),
      contentSource: "default",
    }));

  const dialogue = [...normalizedLines, ...missingLines].slice(0, 9);
  if (!dialogue.length) throw new Error("Dialogue response had no usable lines");
  const isBPhase = String(parsed?.phaseType || phaseType).toUpperCase() === "B";
  const dialogueWithVotes = isBPhase ? fillMissingVotes({ dialogue, sessionRoster }) : dialogue.map((line) => ({ ...line, contributionVote: null, concernVote: null }));
  const normalizedVoteSummary = isBPhase ? normalizeVoteSummary(parsed?.voteSummary, dialogueWithVotes, sessionRoster) : null;
  const normalizedRosterUpdate = isBPhase && Number(roundNumber) < 5 ? normalizeRosterUpdate(parsed?.rosterUpdate, normalizedVoteSummary) : { shouldArchivePerspective: false, reason: isBPhase ? "Final voting phase closes without another observer transition." : "Position update phase only." };
  const normalizedPhaseType = String(parsed?.phaseType || phaseType).toUpperCase() === "B" ? "B" : "A";
  const normalizedRoundNumber = Number(parsed?.roundNumber) > 0 ? Number(parsed.roundNumber) : roundNumber;
  const currentRoundLabel = normalizeShortText(parsed?.phaseLabel || parsed?.currentRoundLabel, 80) || phaseLabel;
  const convergenceLevel = ["low", "medium", "high"].includes(String(parsed?.blueWhaleSummary?.convergenceLevel || "").toLowerCase())
    ? String(parsed.blueWhaleSummary.convergenceLevel).toLowerCase()
    : "low";
  const blueWhaleSummary = {
    title: "Blue Whale Summary",
    text: requireLivePhaseSummary(parsed?.blueWhaleSummary?.text, 260),
    contentSource: "model",
    strongestDisagreement: normalizeShortText(parsed?.blueWhaleSummary?.strongestDisagreement, 180) || normalizeShortText(parsed?.blueWhaleSummary?.nextFocus, 180),
    influenceShift: normalizeShortText(parsed?.blueWhaleSummary?.influenceShift, 180),
    unresolvedQuestion: normalizeShortText(parsed?.blueWhaleSummary?.unresolvedQuestion, 180) || normalizeShortText(parsed?.blueWhaleSummary?.nextFocus, 180),
    convergenceLevel,
    shouldConsiderStopping: parsed?.blueWhaleSummary?.shouldConsiderStopping === true,
    suggestedReasonToStop: normalizeShortText(parsed?.blueWhaleSummary?.suggestedReasonToStop, 160),
    nextFocus: normalizeShortText(parsed?.blueWhaleSummary?.nextFocus, 180),
    compactMemory: {
      mainTension: normalizeShortText(parsed?.blueWhaleSummary?.compactMemory?.mainTension, 160) || normalizeShortText(parsed?.blueWhaleSummary?.nextFocus, 160),
      strongestDisagreement: normalizeShortText(parsed?.blueWhaleSummary?.compactMemory?.strongestDisagreement, 160) || normalizeShortText(parsed?.blueWhaleSummary?.nextFocus, 160),
      whatChangedThisPhase: normalizeShortText(parsed?.blueWhaleSummary?.compactMemory?.whatChangedThisPhase, 160) || "The council added short role-specific statements.",
      whatNextPhaseShouldExamine: normalizeShortText(parsed?.blueWhaleSummary?.compactMemory?.whatNextPhaseShouldExamine, 160) || normalizeShortText(parsed?.blueWhaleSummary?.nextFocus, 160),
    },
  };
  const meetingMemory = {
    phaseHistorySummary: normalizeShortText(parsed?.meetingMemory?.phaseHistorySummary, 300),
    compactSummary: normalizeShortText(parsed?.meetingMemory?.compactSummary, 280) || blueWhaleSummary.text || previousSummary,
    mainTension: normalizeShortText(parsed?.meetingMemory?.mainTension, 180) || blueWhaleSummary.compactMemory.mainTension,
    activeDisagreements: normalizeShortList(parsed?.meetingMemory?.activeDisagreements, 6),
    convergenceLevel,
    memberStates: normalizeMemberStates(parsed?.meetingMemory?.memberStates, sessionRoster),
    activeTensions: normalizeShortList(parsed?.meetingMemory?.activeTensions, 5),
    strongestViews: normalizeShortList(parsed?.meetingMemory?.strongestViews, 5),
    openQuestions: normalizeShortList(parsed?.meetingMemory?.openQuestions, 5),
    convergenceSignals: normalizeShortList(parsed?.meetingMemory?.convergenceSignals, 5),
  };

  return {
    provider: "cloudflare",
    requestedProvider: "cloudflare",
    actualProvider: "cloudflare",
    fallbackUsed: false,
    fallbackReason: "",
    providerErrorShort: "",
    jsonParseFailed: false,
    modelName: "",
    modeId,
    roundNumber: normalizedRoundNumber,
    phaseType: normalizedPhaseType,
    phaseLabel: currentRoundLabel,
    previousSummary,
    currentRoundLabel,
    dialogue: dialogueWithVotes,
    rounds: [{
      id: `round-${normalizedRoundNumber}${normalizedPhaseType.toLowerCase()}`,
      label: currentRoundLabel,
      phaseLabel: currentRoundLabel,
      roundNumber: normalizedRoundNumber,
      phaseType: normalizedPhaseType,
      previousSummary,
      dialogue: dialogueWithVotes,
      voteSummary: normalizedVoteSummary,
      rosterUpdate: normalizedRosterUpdate,
      blueWhaleSummary,
      meetingMemory,
      canContinue: true,
      canStopAndSummarize: true,
    }],
    blueWhaleSummary,
    meetingMemory,
    canContinue: true,
    canStopAndSummarize: true,
    contentDiagnostics: {
      provider: sourceProvider,
      schemaName: sourceProvider === "openai" ? "pdc_phase_dialogue" : "",
      strict: sourceProvider === "openai",
      modelStatementCount: normalizedLines.length,
      normalizedStatementCount: dialogueWithVotes.length,
      visibleStatementCount: dialogueWithVotes.length,
      totalStatementCount: dialogueWithVotes.length,
      ...buildBPhaseDiagnostics(isBPhase ? dialogueWithVotes : [], isBPhase),
      aPhaseVoteLeakDetected: !isBPhase && dialogueWithVotes.some((line) => line.contributionVote || line.concernVote),
      allowedSpeakerIdsForPhase: sessionRoster.map((persona) => persona.id).filter(Boolean),
      generatedSpeakerIds: dialogueWithVotes.map((line) => line.speakerId),
      defaultStatementsInjected: missingLines.length > 0,
      defaultStatementSpeakerIds: missingLines.map((line) => line.speakerId),
      defaultTemplateMatched: defaultStatementIds.length > 0,
      defaultTemplateMatchedSpeakerIds: Array.from(new Set(defaultStatementIds)),
      templateContentDetected: templateMatchedPhrases.length > 0,
      templateMatchedPhrases: Array.from(new Set(templateMatchedPhrases)),
      contentQualityRetryUsed: retryUsed,
      openAiDurationMs: 0,
      retryDurationMs: 0,
      totalPhaseDurationMs: 0,
      retryUsed,
    },
  };
}

function normalizeShortText(value, maxLength) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function normalizeCouncilMemberReferences(result, roster = [], modeId = "personal", userQuestion = "") {
  const aliases = new Map();
  const members = [...resolveSessionRoster({ modeId }), ...(Array.isArray(roster) ? roster : []), resolveFacilitator(modeId)].filter(Boolean);
  for (const persona of members) {
    const id = String(persona.id || "");
    const displayName = persona.displayName || persona.englishName || persona.name;
    if (!id || !displayName) continue;
    aliases.set(id.toLowerCase(), displayName);
    // Legacy personal names are preserved only in stable IDs such as caleb-gu.
    const legacyFullName = id.split("-").map((part) => part ? `${part[0].toUpperCase()}${part.slice(1)}` : "").join(" ");
    if (legacyFullName !== displayName && id.includes("-")) aliases.set(legacyFullName.toLowerCase(), displayName);
  }
  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [...aliases.keys()].sort((a, b) => b.length - a.length).map((alias) => escape(alias).replace(/ /g, "\\s+"));
  const matcher = patterns.length ? new RegExp(`(?<![A-Za-z0-9_-])(?:${patterns.join("|")})(?![A-Za-z0-9_-])`, "gi") : null;
  const protectedQuestion = normalizeShortText(userQuestion, 1200);
  const rewriteText = (value) => matcher ? value.replace(matcher, (alias) => {
    // Proper full names carry capitals; lowercase phrases such as "an iris song" are ordinary prose.
    if (!alias.includes("-") && alias.split(/\s+/).some((part) => !/^[A-Z]/.test(part))) return alias;
    return aliases.get(alias.toLowerCase().replace(/\s+/g, " ")) || alias;
  }) : value;
  const rewrite = (value, key = "") => {
    // IDs, diagnostics and the user's original question remain exact; only returned prose changes.
    if (key === "id" || /Ids?$/.test(key) || ["contentDiagnostics", "decisionOnTable", "supports", "supportReceived", "challenges"].includes(key)) return value;
    if (typeof value === "string") return protectedQuestion
      ? value.split(protectedQuestion).map(rewriteText).join(protectedQuestion)
      : rewriteText(value);
    if (Array.isArray(value)) return value.map((item) => rewrite(item));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, rewrite(child, childKey)]));
    return value;
  };
  return rewrite(result);
}

function requireLivePhaseSummary(value, maxLength) {
  const text = typeof value === "string" ? normalizeShortText(value, maxLength) : "";
  const knownTemplates = [
    pdcPersonaLibrary.find((persona) => persona.id === "blue-whale")?.placeholderSummary,
    "Blue Whale is summarizing the first layer of tension, risks, opportunities, and next-step questions.",
  ];
  if (!text || findTemplateContentPhrases(text).length
    || knownTemplates.some((template) => template && normalizeTemplateText(template) === normalizeTemplateText(text))) {
    throw pdcProviderError("MODEL_INVALID_RESPONSE", 502);
  }
  return text;
}

function isKnownDefaultStatement(text, persona) {
  const normalized = normalizeTemplateText(text);
  if (!normalized) return false;
  const candidates = [
    persona?.statement,
    persona?.placeholderStatement,
    persona?.placeholderStatementPersonal,
    persona?.placeholderStatementCompany,
  ];
  const canonical = findCanonicalPersona(persona?.id);
  if (canonical) {
    candidates.push(canonical.placeholderStatement, canonical.placeholderStatementPersonal, canonical.placeholderStatementCompany);
  }
  return candidates.filter(Boolean).some((value) => normalizeTemplateText(value) === normalized);
}

function normalizeTemplateText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[“”]/g, "\"")
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function findTemplateContentPhrases(text) {
  const checks = [
    ["Building on the last Blue Whale Summary", /building on the last blue whale summary/i],
    ["I would update the [role] position", /i would update the .* position/i],
    ["keep the next move specific", /keep the next move specific/i],
    ["Council dialogue preview for this private pilot", /council dialogue preview for this private pilot/i],
    ["placeholder continuation", /placeholder continuation/i],
  ];
  return checks.filter(([, pattern]) => pattern.test(String(text || ""))).map(([label]) => label);
}

function normalizeStanceType(value) {
  const stanceType = String(value || "").trim().toLowerCase();
  return ["support", "challenge", "clarify", "build", "update", "position", "response", "defend"].includes(stanceType) ? stanceType : "update";
}

function normalizeVote(value, byId) {
  if (!value || typeof value !== "object") return null;
  const targetSpeakerId = String(value.targetSpeakerId || "").trim();
  if (!byId.has(targetSpeakerId)) return null;
  const persona = byId.get(targetSpeakerId);
  return {
    targetSpeakerId,
    targetSpeakerName: normalizeShortText(value.targetSpeakerName, 80) || persona.englishName || persona.name,
    reason: normalizeShortText(value.reason, 160),
  };
}

function buildSimpleVotesBySpeaker(value, byId) {
  const rows = Array.isArray(value) ? value : [];
  const votes = new Map();
  rows.forEach((row) => {
    const speakerId = normalizeShortText(row?.speakerId, 80);
    if (!byId.has(speakerId)) return;
    const contributionTargetId = normalizeShortText(row?.contributionTargetId, 80);
    const concernTargetId = normalizeShortText(row?.concernTargetId, 80);
    const contributionTarget = byId.get(contributionTargetId);
    const concernTarget = byId.get(concernTargetId);
    votes.set(speakerId, {
      contributionVote: contributionTarget ? {
        targetSpeakerId: contributionTarget.id,
        targetSpeakerName: contributionTarget.englishName || contributionTarget.name,
        reason: normalizeShortText(row?.contributionReason, 160) || "This contribution was useful to the phase.",
      } : null,
      concernVote: concernTarget ? {
        targetSpeakerId: concernTarget.id,
        targetSpeakerName: concernTarget.englishName || concernTarget.name,
        reason: normalizeShortText(row?.concernReason, 160) || "This perspective needs more pressure before the next phase.",
      } : null,
    });
  });
  return votes;
}

function fillMissingVotes({ dialogue, sessionRoster }) {
  const rankedTargets = rankDialogueTargets({ dialogue, sessionRoster });
  return dialogue.map((line, index) => {
    const speakerIndex = Math.max(0, sessionRoster.findIndex((persona) => persona.id === line.speakerId));
    const directTarget = line.targetSpeakerId ? sessionRoster.find((persona) => persona.id === line.targetSpeakerId) : null;
    const stanceType = String(line.stanceType || "").toLowerCase();
    const rankedContributionTarget = rankedTargets.find((persona) => persona.id !== line.speakerId) || sessionRoster[(speakerIndex + 1) % sessionRoster.length] || sessionRoster[0];
    const rankedConcernTarget = rankedTargets.find((persona) => persona.id !== line.speakerId && persona.id !== rankedContributionTarget?.id) || directTarget || sessionRoster[(speakerIndex + 2) % sessionRoster.length] || rankedContributionTarget;
    const contributionTarget = directTarget && ["support", "build"].includes(stanceType) ? directTarget : rankedContributionTarget;
    const concernTarget = directTarget && ["challenge", "clarify", "response", "defend"].includes(stanceType) ? directTarget : rankedConcernTarget;
    return {
      ...line,
      contributionVote: line.contributionVote || {
        targetSpeakerId: contributionTarget.id,
        targetSpeakerName: contributionTarget.englishName || contributionTarget.name,
        reason: "This contribution sharpened the council discussion.",
      },
      concernVote: line.concernVote || {
        targetSpeakerId: concernTarget.id,
        targetSpeakerName: concernTarget.englishName || concernTarget.name,
        reason: "This perspective needs the most pressure before the next phase.",
      },
    };
  });
}

function rankDialogueTargets({ dialogue, sessionRoster }) {
  const byId = new Map(sessionRoster.map((persona) => [persona.id, persona]));
  const counts = new Map();
  dialogue.forEach((line) => {
    const targetId = normalizeShortText(line?.targetSpeakerId, 80);
    if (!byId.has(targetId)) return;
    counts.set(targetId, (counts.get(targetId) || 0) + 1);
  });
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => byId.get(id))
    .filter(Boolean);
}

function normalizeVoteSummary(value, dialogue, sessionRoster) {
  const fallback = aggregateVoteSummary({ dialogue, personas: sessionRoster });
  if (!value || typeof value !== "object") return fallback;
  const contributionVotes = normalizeVoteRows(value.contributionVotes, fallback.contributionVotes);
  const concernVotes = normalizeVoteRows(value.concernVotes, fallback.concernVotes);
  const summary = aggregateVoteSummary({ dialogue, personas: sessionRoster });
  summary.contributionVotes = contributionVotes.length ? contributionVotes : summary.contributionVotes;
  summary.concernVotes = concernVotes.length ? concernVotes : summary.concernVotes;
  summary.leadingContributor = normalizeTopVote(value.leadingContributor) || summary.leadingContributor;
  summary.mostPressuredPerspective = normalizeTopVote(value.mostPressuredPerspective) || summary.mostPressuredPerspective;
  summary.suggestedArchivedPerspective = normalizeTopVote(value.suggestedArchivedPerspective) || summary.suggestedArchivedPerspective;
  summary.shouldArchivePerspective = value.shouldArchivePerspective === true ? summary.shouldArchivePerspective : summary.shouldArchivePerspective;
  return summary;
}

function normalizeVoteRows(value, fallback) {
  return Array.isArray(value) ? value.map((row) => ({
    targetSpeakerId: normalizeShortText(row?.targetSpeakerId, 80),
    targetSpeakerName: normalizeShortText(row?.targetSpeakerName, 80),
    count: Number(row?.count) || 0,
    reasons: normalizeShortList(row?.reasons, 5),
  })).filter((row) => row.targetSpeakerId && row.count > 0) : fallback || [];
}

function normalizeTopVote(value) {
  if (!value || typeof value !== "object") return null;
  const speakerId = normalizeShortText(value.speakerId || value.targetSpeakerId, 80);
  if (!speakerId) return null;
  return {
    speakerId,
    speakerName: normalizeShortText(value.speakerName || value.targetSpeakerName, 80),
    count: Number(value.count) || 0,
    reasonSummary: normalizeShortText(value.reasonSummary || value.reason, 180),
  };
}

function normalizeRosterUpdate(value, voteSummary) {
  const fallback = buildRosterUpdate(voteSummary);
  if (!value || typeof value !== "object") return fallback;
  if (value.shouldArchivePerspective !== true) return { shouldArchivePerspective: false, reason: normalizeShortText(value.reason, 200) || fallback.reason };
  const archivedSpeakerId = normalizeShortText(value.archivedSpeakerId, 80) || fallback.archivedSpeakerId;
  if (!archivedSpeakerId) return fallback;
  return {
    shouldArchivePerspective: fallback.shouldArchivePerspective,
    archivedSpeakerId,
    archivedSpeakerName: normalizeShortText(value.archivedSpeakerName, 80) || fallback.archivedSpeakerName,
    reason: normalizeShortText(value.reason, 220) || fallback.reason,
  };
}

function normalizeShortList(value, maxItems) {
  return Array.isArray(value)
    ? value.map((item) => normalizeShortText(item, 120)).filter(Boolean).slice(0, maxItems)
    : [];
}

function normalizeMemberStates(value, sessionRoster) {
  const source = value && typeof value === "object" ? value : {};
  return Object.fromEntries(sessionRoster.map((persona) => {
    const state = source[persona.id] && typeof source[persona.id] === "object" ? source[persona.id] : {};
    return [persona.id, {
      stance: normalizeShortText(state.stance, 160),
      supports: normalizeShortList(state.supports, 4),
      challenges: normalizeShortList(state.challenges, 4),
      lastContribution: normalizeShortText(state.lastContribution, 180),
      changedMind: state.changedMind === true,
    }];
  }));
}

function createPlaceholderFinalRecap({ modeId, modeLabel, userQuestion, activeRoster, observerRoster, latestPhase, meetingMemory, voteSummary, userInterventions }) {
  const reintroduced = buildFinalReintroducedPerspective({ observerRoster, latestPhase, voteSummary });
  const latestSummary = latestPhase?.blueWhaleSummary?.text || meetingMemory?.compactSummary || "";
  const supported = voteSummary?.leadingContributor?.speakerName || activeRoster[0]?.englishName || activeRoster[0]?.name || "the leading contribution";
  const pressured = voteSummary?.mostPressuredPerspective?.speakerName || observerRoster[0]?.englishName || observerRoster[0]?.name || "the most pressured perspective";
  return {
    provider: "placeholder",
    actualProvider: "placeholder",
    requestedProvider: "placeholder",
    fallbackUsed: true,
    fallbackReason: "Placeholder final recap used.",
    finalReintroducedPerspective: reintroduced,
    recap: {
      decisionFrame: `The council reviewed: "${userQuestion}". The final recap uses compact meeting memory, voting signals, and observer status rather than a full transcript.`,
      coreTension: latestPhase?.blueWhaleSummary?.strongestDisagreement || meetingMemory?.mainTension || "The core tension is between supported opportunity, practical risk, and what should be tested next.",
      councilHighlights: [
        `${supported} gained support as a useful contribution.`,
        `${pressured} received the most concern pressure and remains useful as a caution.`,
        reintroduced ? `${reintroduced.speakerName} was reintroduced because ${reintroduced.reasonForReintroduction}` : "No archived perspective needed reintroduction.",
      ],
      debateSnapshot: latestPhase?.blueWhaleSummary?.strongestDisagreement || "The council challenged optimistic and cautious perspectives until the next practical test became clearer.",
      condensedReview: latestSummary || "The discussion narrowed toward a practical next step while preserving cautions from archived perspectives.",
      finalRecommendation: "Treat the strongest supported view as a working direction, protect against the main caution, and test with a small reversible step.",
      nextActions: ["Write the next test in one sentence.", "Name the risk that would stop the plan.", "Review the result before widening the commitment."],
      whatNotToDo: ["Do not treat the recap as a command.", "Do not ignore the archived perspective.", "Do not expand before the smallest test produces a signal."],
      reflectionNote: "This is a structured decision reflection. The final judgment remains yours.",
    },
    blueWhaleFinalNote: "Blue Whale used compact meeting memory, voting signals, and observer status to produce this recap.",
  };
}

function buildFinalReintroducedPerspective({ observerRoster, latestPhase, voteSummary }) {
  const observer = Array.isArray(observerRoster) && observerRoster.length ? observerRoster[0] : null;
  if (!observer) return null;
  return {
    speakerId: observer.id,
    speakerName: observer.englishName || observer.name,
    speakerChineseName: observer.name && observer.name !== observer.englishName ? observer.name : "",
    role: observer.role,
    reasonForReintroduction: voteSummary?.mostPressuredPerspective?.reasonSummary || "this archived perspective still speaks to the final tension",
    finalReflection: `${observer.englishName || observer.name}: My archived perspective should still be checked before the final decision because ${observer.role} may reveal a missed constraint.`,
  };
}

async function generateOpenAiFinalRecap({ modeId, modeLabel, userQuestion, activeRoster, observerRoster, latestPhase, meetingMemory, voteSummary, userInterventions, env, tierInfo = null, provider = "openai" }) {
  const model = getPdcFinalModel(env, tierInfo, provider);
  const prompt = buildCloudflareFinalRecapPrompt({ modeLabel, userQuestion, activeRoster, observerRoster, latestPhase, meetingMemory, voteSummary, userInterventions });
  const archivedSummaryCount = buildArchivedObserverSummaries(observerRoster).length;
  const contentDiagnostics = {
    finalRecapProvider: provider,
    finalRecapPromptCharLength: prompt.length,
    finalRecapOutputCharLength: 0,
    finalRecapSchemaName: "pdc_final_recap",
    finalRecapStrict: true,
    finalRecapActiveRosterPromptCount: Array.isArray(activeRoster) ? activeRoster.length : 0,
    finalRecapObserverSummaryPromptCount: archivedSummaryCount,
    archivedSummaryIncluded: archivedSummaryCount > 0,
    observerProfilesOmittedFromPrompt: archivedSummaryCount > 0,
    costOptimizationApplied: archivedSummaryCount > 0,
    finalRecapOpenAiDurationMs: 0,
    finalRecapTotalDurationMs: 0,
  };
  const startedAt = Date.now();
  const parsed = await (provider === "gemini" ? callGeminiJsonWithRetry : callOpenAiJsonWithRetry)({
    env,
    model,
    instructions: "You are Blue Whale, the PDC facilitator. Generate a concise final Council Recap from the actual phase memory, votes, and observer status. Return JSON only. Do not include markdown, hidden reasoning, generic templates, role descriptions, or professional advice claims.",
    prompt,
    schemaName: "pdc_final_recap",
    schema: pdcFinalRecapSchema,
    maxOutputTokens: 3200,
    retryMaxOutputTokens: 4200,
    retryInstructions: "The previous final recap response was invalid JSON. Return only one complete valid JSON object matching the final recap schema, with strings and arrays only where requested. No markdown or extra text.",
    diagnostics: contentDiagnostics,
  });
  validateLiveFinalRecap(parsed);
  contentDiagnostics.finalRecapGeminiDurationMs = contentDiagnostics.geminiDurationMs || 0;
  contentDiagnostics.finalRecapOpenAiDurationMs = contentDiagnostics.openAiDurationMs || contentDiagnostics.jsonRepairRetryDurationMs || 0;
  contentDiagnostics.finalRecapTotalDurationMs = Date.now() - startedAt;
  contentDiagnostics.finalRecapOutputCharLength = contentDiagnostics.outputCharLength || 0;
  return normalizeFinalRecapResult(parsed, { activeRoster, observerRoster, latestPhase, voteSummary, requestedProvider: provider, actualProvider: provider, modelName: model, contentDiagnostics });
}

async function generateCloudflareFinalRecap({ modeId, modeLabel, userQuestion, activeRoster, observerRoster, latestPhase, meetingMemory, voteSummary, userInterventions, env }) {
  const model = String(env.PDC_CLOUDFLARE_MODEL || defaultCloudflareModel).trim();
  const prompt = buildCloudflareFinalRecapPrompt({ modeLabel, userQuestion, activeRoster, observerRoster, latestPhase, meetingMemory, voteSummary, userInterventions });
  const result = await env.AI.run(model, {
    messages: [
      { role: "system", content: "You are Blue Whale, the PDC facilitator. Return JSON only. Do not include markdown or hidden reasoning." },
      { role: "user", content: prompt },
    ],
    max_tokens: 1200,
  });
  const parsed = parseJsonObject(extractCloudflareText(result));
  return normalizeFinalRecapResult(parsed, { activeRoster, observerRoster, latestPhase, voteSummary, requestedProvider: "cloudflare", actualProvider: "cloudflare", modelName: model });
}

function buildCloudflareFinalRecapPrompt({ modeLabel, userQuestion, activeRoster, observerRoster, latestPhase, meetingMemory, voteSummary, userInterventions }) {
  const archivedSummaries = buildArchivedObserverSummaries(observerRoster);
  const finalContext = buildFinalRecapContext({ activeRoster, latestPhase, meetingMemory, voteSummary });
  return `You are Blue Whale, the PDC facilitator.
Generate the final Council Recap from compact PDC meeting memory.
Do not restart from zero. Do not write a generic answer.
Reflect actual tensions, challenges, votes, observer status, and any reintroduced perspective.
If the user question or user guidance is Chinese, output Chinese. If both are English, output English.
Use only the current roster display names in all recap prose and reflection text. Speaker IDs are metadata, never names to print or expand into old names.
Separate supplied evidence and recorded observations from proposed actions and unverified assumptions. Label any new numerical estimate or test threshold as a proposal, not an established fact.

Decision question:
${userQuestion}

Mode:
${modeLabel}

Latest phase:
${JSON.stringify(finalContext.latestPhase)}

Meeting memory:
${JSON.stringify(finalContext.meetingMemory)}

Vote summary:
${JSON.stringify(finalContext.voteSummary)}

Active roster:
${activeRoster.map((p) => `${p.id}: displayName=${p.displayName || p.englishName || p.name} — ${p.role}`).join("\n")}

Archived perspective summaries:
${archivedSummaries.map((p) => `${p.speakerId}: ${p.name} — ${p.role}. Archived phase: ${p.archivedPhase || "not specified"}. Archived because: ${p.reasonArchived || "not specified"}. Archived stance: ${p.archivedView || "not specified"}. Last contribution: ${p.lastContribution || "not specified"}.`).join("\n") || "None"}

Active user conditions (apply all of them, disregarding earlier conditions missing from this list):
${(userInterventions || []).filter(Boolean).join("\n") || "None"}

Return JSON only:
{
  "finalReintroducedPerspective": {
    "speakerId": "",
    "speakerName": "",
    "speakerChineseName": "",
    "role": "",
    "reasonForReintroduction": "",
    "finalReflection": ""
  },
  "recap": {
    "decisionFrame": "",
    "coreTension": "",
    "councilHighlights": [],
    "debateSnapshot": "",
    "condensedReview": "",
    "finalRecommendation": "",
    "nextActions": [],
    "whatNotToDo": [],
    "reflectionNote": ""
  },
  "blueWhaleFinalNote": ""
}`;
}

function buildFinalRecapContext({ activeRoster, latestPhase, meetingMemory, voteSummary }) {
  const textFields = (source, limits) => Object.fromEntries(Object.entries(limits)
    .map(([key, limit]) => [key, normalizeShortText(source?.[key], limit)]));
  const listFields = (source, keys) => Object.fromEntries(keys.map((key) => [key, normalizeShortList(source?.[key], 6)]));
  const compactVote = (vote) => vote && typeof vote === "object" ? {
    targetSpeakerId: normalizeShortText(vote.targetSpeakerId, 80),
    reason: normalizeShortText(vote.reason, 160),
  } : null;
  const phaseSummary = latestPhase?.blueWhaleSummary;
  const compactPhase = {
    phaseLabel: normalizeShortText(latestPhase?.phaseLabel || latestPhase?.label, 100),
    phaseType: normalizeShortText(latestPhase?.phaseType, 8),
    roundNumber: Number(latestPhase?.roundNumber) || 0,
    blueWhaleSummary: {
      ...textFields(phaseSummary, { text: 320, strongestDisagreement: 200, influenceShift: 200, unresolvedQuestion: 200, nextFocus: 200 }),
      compactMemory: textFields(phaseSummary?.compactMemory, { mainTension: 180, strongestDisagreement: 180, whatChangedThisPhase: 180, whatNextPhaseShouldExamine: 180 }),
    },
    dialogue: (Array.isArray(latestPhase?.dialogue) ? latestPhase.dialogue : []).slice(0, 12).map((line) => ({
      ...textFields(line, { speakerId: 80, text: 260, stance: 160, stanceShift: 160, historyNote: 160, targetSpeakerId: 80 }),
      contributionVote: compactVote(line?.contributionVote),
      concernVote: compactVote(line?.concernVote),
    })),
    rosterUpdate: {
      shouldArchivePerspective: latestPhase?.rosterUpdate?.shouldArchivePerspective === true,
      ...textFields(latestPhase?.rosterUpdate, { archivedSpeakerId: 80, archivedSpeakerName: 80, reason: 220 }),
    },
  };
  const compactMemory = {
    ...textFields(meetingMemory, { decisionFrame: 300, phaseHistorySummary: 500, compactSummary: 500, coreTension: 240, mainTension: 240 }),
    ...listFields(meetingMemory, ["activeDisagreements", "activeTensions", "strongestViews", "strongestArguments", "risksToWatch", "opportunitiesToKeep", "emotionalSignals", "openQuestions", "convergenceSignals"]),
    compactMemory: textFields(meetingMemory?.compactMemory, { mainTension: 180, strongestDisagreement: 180, whatChangedThisPhase: 180, whatNextPhaseShouldExamine: 180 }),
    memberStateSummaries: buildCompactMemberStateSummaries(meetingMemory, activeRoster),
    memberStates: (Array.isArray(activeRoster) ? activeRoster : []).slice(0, 12).map((persona) => {
      const state = meetingMemory?.memberStates?.[persona.id];
      return {
        speakerId: persona.id,
        ...textFields(state, { stance: 160, influence: 120, currentStance: 160, lastContribution: 180 }),
        ...listFields(state, ["supports", "supportReceived", "challenges"]),
      };
    }),
  };
  const compactTopVote = (row) => row && typeof row === "object" ? {
    ...textFields(row, { speakerId: 80, speakerName: 80, reasonSummary: 180, reason: 180 }),
    count: Math.max(0, Math.min(12, Number(row.count) || 0)),
  } : null;
  const compactVoteRows = (rows) => (Array.isArray(rows) ? rows : []).slice(0, 12).map((row) => ({
    ...textFields(row, { targetSpeakerId: 80, targetSpeakerName: 80 }),
    count: Math.max(0, Math.min(12, Number(row?.count) || 0)),
    reasons: normalizeShortList(row?.reasons, 5),
  }));
  return {
    latestPhase: compactPhase,
    meetingMemory: compactMemory,
    voteSummary: {
      contributionVotes: compactVoteRows(voteSummary?.contributionVotes),
      concernVotes: compactVoteRows(voteSummary?.concernVotes),
      leadingContributor: compactTopVote(voteSummary?.leadingContributor),
      mostPressuredPerspective: compactTopVote(voteSummary?.mostPressuredPerspective),
      suggestedArchivedPerspective: compactTopVote(voteSummary?.suggestedArchivedPerspective),
    },
  };
}

function buildArchivedObserverSummaries(observerRoster) {
  if (!Array.isArray(observerRoster) || !observerRoster.length) return [];
  return observerRoster.map((persona) => ({
    speakerId: persona.id,
    name: persona.englishName || persona.name || "",
    role: normalizeShortText(persona.role || "", 80),
    reasonArchived: normalizeShortText(persona.archivedReason || persona.reason || "", 120),
    archivedView: normalizeShortText(persona.archivedStance || persona.lastContribution || persona.archivedView || "", 160),
    lastContribution: normalizeShortText(persona.lastContribution || "", 160),
    archivedPhase: normalizeShortText(persona.archivedAtPhaseLabel || "", 120),
  })).filter((item) => item.speakerId);
}

function validateLiveFinalRecap(parsed) {
  const recap = parsed?.recap;
  if (!recap || ["decisionFrame", "coreTension", "condensedReview", "finalRecommendation"].some(key => typeof recap[key] !== "string" || !recap[key].trim())
    || !Array.isArray(recap.nextActions) || !recap.nextActions.some(value => typeof value === "string" && value.trim())) {
    throw pdcProviderError("MODEL_INVALID_RESPONSE", 502);
  }
}

function normalizeFinalRecapResult(parsed, context) {
  const recap = parsed?.recap && typeof parsed.recap === "object" ? parsed.recap : {};
  const actualProvider = context.actualProvider || context.requestedProvider || "cloudflare";
  return {
    provider: actualProvider,
    actualProvider,
    requestedProvider: context.requestedProvider,
    fallbackUsed: false,
    fallbackReason: "",
    modelName: context.modelName,
    schemaName: ["openai", "gemini"].includes(actualProvider) ? "pdc_final_recap" : "",
    strict: ["openai", "gemini"].includes(actualProvider),
    jsonParseFailed: false,
    contentDiagnostics: context.contentDiagnostics || null,
    finalReintroducedPerspective: normalizeReintroduced(parsed?.finalReintroducedPerspective, context.observerRoster),
    recap: {
      decisionFrame: normalizeRecapText(recap.decisionFrame, 900),
      coreTension: normalizeRecapText(recap.coreTension, 900),
      councilHighlights: normalizeRecapList(recap.councilHighlights, 8),
      debateSnapshot: normalizeRecapText(recap.debateSnapshot, 900),
      condensedReview: normalizeRecapText(recap.condensedReview, 900),
      finalRecommendation: normalizeRecapText(recap.finalRecommendation, 900),
      nextActions: normalizeRecapList(recap.nextActions, 6),
      whatNotToDo: normalizeRecapList(recap.whatNotToDo, 6),
      reflectionNote: normalizeRecapText(recap.reflectionNote, 500) || "The final judgment remains yours.",
    },
    blueWhaleFinalNote: normalizeShortText(parsed?.blueWhaleFinalNote, 500),
  };
}

function normalizeReintroduced(value, observerRoster = []) {
  if (!value || typeof value !== "object") return null;
  const speakerId = normalizeShortText(value.speakerId, 80);
  const observer = observerRoster.find((persona) => persona.id === speakerId);
  const finalReflection = normalizeRecapText(value.finalReflection, 600);
  if (!speakerId || !observer || !finalReflection) return null;
  const canonical = findCanonicalPersona(speakerId);
  return {
    speakerId,
    speakerName: canonical?.englishName || observer.englishName || observer.name || normalizeRecapText(value.speakerName, 100),
    speakerChineseName: canonical?.name && canonical.name !== canonical.englishName ? canonical.name : observer.name && observer.name !== observer.englishName ? observer.name : normalizeRecapText(value.speakerChineseName, 100),
    role: canonical?.role || observer.role || normalizeRecapText(value.role, 120),
    reasonForReintroduction: normalizeRecapText(value.reasonForReintroduction, 300),
    finalReflection,
  };
}

function findCanonicalPersona(personaId) {
  const id = normalizeShortText(personaId, 80);
  return id ? pdcPersonaLibrary.find((persona) => persona.id === id) : null;
}

function findCanonicalPersonaByName(name) {
  const normalizedName = normalizeShortText(name, 120).toLowerCase();
  if (!normalizedName) return null;
  return pdcPersonaLibrary.find((persona) => [persona.englishName, persona.name].filter(Boolean).some((value) => value.toLowerCase() === normalizedName)) || null;
}

function normalizeRecapList(value, maxItems) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeRecapText(item, 500)).filter(Boolean).slice(0, maxItems);
  }
  const text = normalizeRecapText(value, 900);
  return text ? [text] : [];
}

function normalizeRecapText(value, maxLength = 900) {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return normalizeShortText(value, maxLength);
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeRecapText(item, Math.floor(maxLength / Math.max(1, value.length)) || maxLength)).filter(Boolean).join(" ");
  }
  if (value && typeof value === "object") {
    const keys = ["speaker", "speakerName", "name", "title", "role", "action", "warning", "summary", "text", "reason", "why", "detail", "details", "recommendation", "note"];
    const parts = keys.map((key) => normalizeRecapText(value[key], 220)).filter(Boolean);
    if (parts.length >= 2) return normalizeShortText(`${parts[0]}: ${parts.slice(1).join(" — ")}`, maxLength);
    if (parts.length === 1) return normalizeShortText(parts[0], maxLength);
    try {
      return normalizeShortText(JSON.stringify(value), maxLength);
    } catch {
      return "";
    }
  }
  return "";
}

function buildPlaceholderSections({ isCompany, safeQuestion, personas }) {
  const roleHighlights = personas.map((persona) => `${persona.role}: ${persona.statement}`);
  return {
    decisionFrame: isCompany
      ? `You are exploring a product or company decision: "${safeQuestion}". This placeholder frames it as a question of user value, execution cost, privacy boundaries, visual trust, and strategic timing.`
      : `You are exploring a personal decision: "${safeQuestion}". This placeholder frames it as a question of evidence, desire, downside, opportunity, relationships, energy, and timing.`,
    coreTension: isCompany
      ? "The core tension is between proving real user value, keeping the experience calm and trustworthy, controlling technical and operational cost, and choosing the right moment to widen access."
      : "The core tension is between what you want, what the evidence supports, what could go wrong, what the long-term opportunity might be, and whether your current time and energy can carry the choice.",
    councilHighlights: roleHighlights,
    debateSnapshot: isCompany
      ? "Rex Velocity asks whether the idea creates real traction; Vera Flow pushes back that first-time clarity must come before expansion; Max Stack adds that cost limits and failure behavior need to be visible before scaling."
      : "Rex Velocity asks what facts are still missing; Vera Flow pushes back that the choice also needs emotional honesty; Max Build adds that the downside should be named before the decision becomes too attractive.",
    condensedReview: "This is a Council Preview in placeholder mode. A full live council review will later deepen the discussion, track stance changes, and produce a more complete decision memo.",
    finalRecommendation: isCompany
      ? "Treat this as a structured test output. Keep the first version narrow, measure whether users understand it, and expand only after trust, cost, and feedback signals are clear."
      : "Treat this as a reflection preview. Clarify the real question, name the strongest risk, and choose a small reversible step that creates evidence without forcing a final answer too early.",
    nextActions: isCompany
      ? [
          "Write the smallest product decision in one sentence.",
          "Define one user signal, one trust risk, and one operational limit to monitor.",
          "Run a controlled pilot before widening the audience.",
        ]
      : [
          "List the facts you still need before deciding.",
          "Name the emotional reason this decision matters.",
          "Choose one small test that protects your time and energy.",
        ],
    whatNotToDo: isCompany
      ? [
          "Do not present placeholder output as live PDC generation.",
          "Do not collect identity data that the pilot does not need.",
          "Do not expand the pilot before the controlled loop works reliably.",
        ]
      : [
          "Do not treat this placeholder as a command or professional advice.",
          "Do not share sensitive personal, medical, legal, financial, or confidential information.",
          "Do not make a high-stakes irreversible decision from one preview.",
        ],
    reflectionNote: "This is a placeholder reflection preview. The final judgment remains yours.",
  };
}
