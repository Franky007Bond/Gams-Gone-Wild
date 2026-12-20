// The authorization matrix (REQ-024; SC-001, SC-002). One line per exported application command:
// who may call it. tests/security-boundary.test.ts reads every `src/server/*/commands.ts` and
// fails when a command is missing here, so a new operation (REQ-018 export and deletion, REQ-025,
// ...) cannot ship without declaring its access class and passing the checks for that class.
//
//   public           no session needed; takes no identity from the caller (sign-in, join)
//   resolver         the session reader itself (`getCurrentMember`, `requireMember`)
//   member           `requireMember()` before any data is touched
//   member-optional  `getCurrentMember()` before any data is touched; nothing for a signed-out caller
//   organizer        member check, then the named service function checks the Organizer role
//   internal         composed by other commands, takes no browser input (effects, rechecks)
//   token            a signed token in the request is the proof (unsubscribe)
//   cron             a scheduled-trigger secret is the proof (SC-014)
//   monitoring       sends a redacted report; never reads a request or returns data

export type Access =
  | "public"
  | "resolver"
  | "member"
  | "member-optional"
  | "organizer"
  | "internal"
  | "token"
  | "cron"
  | "monitoring";

export interface Operation {
  access: Access;
  /** For `organizer`: the service function that checks the role, and the file it lives in. */
  service?: { file: string; name: string };
}

const organizer = (file: string, name: string): Operation => ({
  access: "organizer",
  service: { file: `src/server/${file}/service.ts`, name },
});

export const OPERATIONS: Record<string, Record<string, Operation>> = {
  account: {
    submitDataExport: { access: "member" },
    submitAccountDeletion: { access: "member" },
  },
  access: {
    submitJoin: { access: "public" },
    submitNewLink: { access: "public" },
    finishSignIn: { access: "public" },
    getCurrentMember: { access: "resolver" },
    requireMember: { access: "resolver" },
  },
  activities: {
    submitNewActivity: { access: "member" },
    submitImportedActivity: { access: "member" },
    submitActivityEdit: { access: "member" },
    submitActivityDelete: { access: "member" },
    readOwnActivity: { access: "member" },
    readOwnActivities: { access: "member" },
  },
  analysis: {
    readOwnAnalysis: { access: "member" },
    submitGroupComparison: { access: "member" },
  },
  analytics: {
    reportBrowserEvent: { access: "member-optional" },
    readUsageAnalyticsView: organizer("analytics", "readUsageAnalytics"),
  },
  astro: {
    readAstroContext: { access: "member-optional" },
    readAstroAdminView: organizer("astro", "readAstroAdmin"),
    submitAstroLineAdd: organizer("astro", "addAstroLine"),
    submitAstroLineSave: organizer("astro", "saveAstroLine"),
    submitAstroLineRemoval: organizer("astro", "removeAstroLine"),
  },
  badges: {
    readOwnShelf: { access: "member" },
    readGroupBadgesIfSignedIn: { access: "member-optional" },
    readOwnUnseenBadges: { access: "member-optional" },
    markOwnBadgesSeen: { access: "member-optional" },
    badgeEffects: { access: "internal" },
    recheckBadges: { access: "internal" },
  },
  challenges: {
    readChallengesIfSignedIn: { access: "member-optional" },
    readChallengeAdmin: { access: "member" },
    submitChallenge: organizer("challenges", "startChallenge"),
    submitChallengeEnd: organizer("challenges", "endChallenge"),
    challengeEffects: { access: "internal" },
  },
  feed: {
    readOwnFeed: { access: "member" },
    readOwnGroupSummary: { access: "member" },
    readRecentFeedIfSignedIn: { access: "member-optional" },
    readGroupSummaryIfSignedIn: { access: "member-optional" },
    submitCheer: { access: "member" },
    submitCheerRemove: { access: "member" },
  },
  goals: {
    readGoalsIfSignedIn: { access: "member-optional" },
    readOwnGoals: { access: "member" },
    submitGoal: { access: "member" },
    submitGoalPause: { access: "member" },
    submitGoalRemove: { access: "member" },
    goalEffects: { access: "internal" },
  },
  jobs: {
    handleWeeklyRecapRequest: { access: "cron" },
    handleKeepAliveRequest: { access: "cron" },
  },
  members: {
    readMemberAdminView: organizer("members", "readMemberAdmin"),
    submitInviteRegeneration: organizer("members", "regenerateInviteCode"),
    submitMemberRemoval: organizer("members", "removeMember"),
  },
  monitoring: {
    reportCrash: { access: "monitoring" },
    reportBrowserCrash: { access: "monitoring" },
    reportImportFailure: { access: "monitoring" },
    reportRecapFailure: { access: "monitoring" },
    resetMonitorForTests: { access: "monitoring" },
  },
  motivation: {
    requestOwnMotivation: { access: "member" },
    submitFavorite: { access: "member" },
    readOwnFavorites: { access: "member" },
    submitVideoReport: { access: "member" },
    submitOwnSuggestion: { access: "member" },
  },
  organizer: {
    readOrganizerHomeView: organizer("organizer", "readOrganizerHome"),
    readSuggestionQueueView: organizer("organizer", "readSuggestionQueue"),
    submitSuggestionSave: organizer("organizer", "saveSuggestion"),
    submitSuggestionRejection: organizer("organizer", "rejectSuggestion"),
    submitVideoRemoval: organizer("organizer", "removeVideo"),
    submitVideoChecked: organizer("organizer", "markVideoChecked"),
    readGroupHealthView: organizer("organizer", "readGroupHealth"),
  },
  profile: {
    needsSetup: { access: "member-optional" },
    readSetupComplete: { access: "member" },
    readOwnProfileSettings: { access: "member" },
    submitSetup: { access: "member" },
    submitSettings: { access: "member" },
  },
  recap: {
    runWeeklyRecap: { access: "internal" },
    unsubscribeWithToken: { access: "token" },
  },
  resources: {
    readOwnResourceLibrary: { access: "member" },
    submitOwnResourceSuggestion: { access: "member" },
    submitResourceReport: { access: "member" },
    countResourceOpened: { access: "member" },
    readResourceAdminView: organizer("resources", "readResourceAdmin"),
    submitResourceAdd: organizer("resources", "addResource"),
    submitResourceSave: organizer("resources", "saveResource"),
    submitResourceRejection: organizer("resources", "rejectResource"),
    submitResourceRemoval: organizer("resources", "removeResource"),
    submitResourceChecked: organizer("resources", "markResourceChecked"),
  },
  trek: {
    readCountdownIfSignedIn: { access: "member-optional" },
    readTrekSettingView: organizer("trek", "readTrekSetting"),
    submitTrekDate: organizer("trek", "saveTrekDate"),
  },
};
