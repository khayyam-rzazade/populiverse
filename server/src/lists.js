// The fixed lists of the sign-up form. The page shows the same lists; the
// server accepts nothing else.

export const POSITIONS = [
  "PhD Candidate",
  "Postdoctoral Researcher",
  "Lecturer or Assistant Professor",
  "Associate Professor",
  "Professor",
  "Researcher Outside Academia",
  "Student",
  "Journalist",
  "Policy or NGO",
  "Other",
  "Prefer Not to Respond"
];

export const FIELDS = [
  "Political Science",
  "International Relations",
  "Sociology",
  "Communication and Media",
  "History",
  "Economics",
  "Law",
  "Philosophy",
  "Other",
  "Prefer Not to Respond"
];

// The one answer of both lists that opens a box to type in. What is typed is
// kept in its own column, beside the answer "Other" and never in place of it
// (master plan, section 18, stage 2, batch 4, A3).
export const OTHER = "Other";

// The question every account answers: would you like to write for the
// Commentary? The answer is kept in these words, as the lists above are.
export const COMMENTARY = ["Yes", "Maybe Later", "No"];

// The six colours a reader can give a project (the tidy-up and colour round of
// 17 November 2026, Part F). Only these names are kept; the page draws them.
export const PROJECT_COLOURS = ["moss", "plum", "slate", "sand", "rose", "stone"];

// The feedback card (master plan, section 18, stage 2, batch 5, Part A). What
// a reader may tick under "What do you use it for?" and "Would you like to help
// PopuliVerse grow?", kept in these words.
export const FEEDBACK_USES = ["The Library", "The Monitor", "The Commentary", "The Data Pages", "The Workspace"];
export const HELP_NOT_NOW = "Not Now";
export const HELP_COMMENTARY = "Write for the Commentary";
export const FEEDBACK_HELP = [
  HELP_COMMENTARY,
  "Tell a Colleague or a Student",
  "Cite It in My Work",
  "Use It in My Teaching",
  "Suggest Works the Library Lacks",
  "Try New Tools Before They Open",
  HELP_NOT_NOW
];

// Two-letter country codes (ISO 3166-1), for an institution typed by hand.
export const COUNTRIES = new Set(
  (
    "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
    "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
    "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
    "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT " +
    "MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
    "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG " +
    "UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
  ).split(" ")
);

// Limits that keep the database safe from misuse.
export const LIMITS = {
  pagesPerAccount: 2000,
  pagesPerGuest: 20,
  charsPerPage: 200000,
  charsPerTitle: 200,
  charsPerName: 120,
  charsPerInstitution: 200,
  // The registration form of batch 4: one line of research interests, and the
  // box that "Other" opens under a position or a field.
  charsPerInterests: 200,
  charsPerOther: 100,
  invites: 500,
  // What a reader keeps (batch 2). A guest's limit is there so that a script
  // cannot fill the database (section 17, item 37).
  keptPerAccount: 2000,
  keptPerGuest: 50,
  charsPerRef: 200,
  charsPerCard: 600,
  charsPerExtra: 300,
  charsPerAbstract: 6000,
  charsPerNote: 20000,
  charsPerTag: 40,
  tagsPerThing: 12,
  charsPerMark: 1000,
  marksPerWork: 50,
  // Write, projects and the figures sent from the Data pages (batch 3).
  projectsPerAccount: 200,
  projectsPerGuest: 3,
  thingsPerProject: 2000,
  draftsPerAccount: 200,
  draftsPerGuest: 3,
  charsPerDraft: 400000,
  charsPerQuestion: 600,
  // A picture of a whole map, drawn 1200 wide with the typeface inside it, is
  // the largest a Data page sends; the limit leaves room for it, and stays well
  // under what one row of the database may hold (2 MB).
  figuresPerAccount: 30,
  figuresPerGuest: 3,
  charsPerFigure: 900000,
  charsPerSource: 2000,
  charsPerCite: 2000,
  charsPerBibtex: 4000,
  // The reader's own events in a chronology (batch 4, Part B). A guest's limit
  // is there so that a script cannot fill the database (section 17, item 37).
  eventsPerAccount: 2000,
  eventsPerGuest: 50,
  charsPerEvent: 600,
  charsPerEventSource: 300,
  // The feedback card (batch 5, Part A): what a reader types under "What is
  // missing or awkward?".
  charsPerFeedback: 2000,
  // Cloudflare's database takes a LIKE pattern of at most 50 bytes, so what a
  // reader searches for is cut to fit before it becomes one.
  bytesPerPattern: 46,
  // Screen, the Review Flow Figure and the Research Log (batch 6, Parts B to
  // E). One screening for each project. A guest's limit is there so that a
  // script cannot fill the database (section 17, item 37).
  worksPerScreening: 5000,
  worksPerScreeningGuest: 200,
  charsPerWorkLine: 300,
  charsPerCriteria: 4000,
  reasonsPerScreening: 20,
  charsPerReason: 120,
  charsPerLogNote: 4000,
  // Notes and new versions of the criteria and the reasons, which a reader
  // writes; the entries the server writes itself are never refused.
  logEntriesByReader: 1000,
  searchesPerScreening: 100,
  // A search of the Library's box holds 1,500 characters (Fable's check of
  // batch 8a, M3), and the address of its view has room for them written out.
  charsPerViewAddress: 16000,
  charsPerSearchWords: 1500,
  charsPerFilters: 2000,
  inviteDays: 14,
  // Bring Your Own Library (batch 8, Part C). A guest's limit is there so that
  // a script cannot fill the database (section 17, item 37). Only a finished
  // account suggests works, and so many in a day at most.
  bringPerAccount: 5000,
  bringPerGuest: 200,
  charsPerBringTitle: 500,
  charsPerBringPeople: 500,
  charsPerBringContainer: 300,
  charsPerDoi: 200,
  suggestionsPerDay: 200,
  // All readers together: so many new works a day reach the editor's desk
  // (the editor's decision on Fable's check of batch 8a, M9).
  suggestionsPerDayAll: 2000,
  // Your Own Excerpts (batch 8b, Part D). A flat list of codes for each
  // project; passages for the whole account. A guest's limit is there so that
  // a script cannot fill the database (section 17, item 37).
  codesPerCodebook: 100,
  excerptsPerAccount: 2000,
  excerptsPerGuest: 100,
  charsPerPassage: 2000,
  charsPerPageMark: 40,
  charsPerCodeName: 80,
  charsPerDefinition: 300,
  charsPerExcerptRef: 600,
  charsPerShort: 120
};

// The colours a code can have: the six of a project (batch 8b, D2).
export const CODE_COLOURS = PROJECT_COLOURS;

// The verdicts of each round of a screening, in the order the page and the
// agreement table show them (batch 6, Part B).
export const SCREEN_ROUNDS = {
  ta: ["include", "maybe", "exclude"],
  ft: ["include", "exclude", "notfound"]
};
