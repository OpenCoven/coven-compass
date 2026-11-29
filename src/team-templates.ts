// @generated from src/team-templates.ts
const CovenTeamTemplates = (() => {
  type Role = 'Correspondent' | 'Hacker' | 'Recorder' | 'Researcher' | 'Reviewer';
  interface Workflow {
    id: string;
    name: string;
    purpose: string;
    role: Role;
    says: string[];
    tasks: [name: string, owner: Role | 'lead'][];
    deliver: ['report' | 'documentation' | 'database', string[]][];
    sources: number;
    reviews: number;
    minutes: number;
    evidence: string;
  }

  const catalog: Workflow[] = [
    {
      id: 'support-triage', name: 'Support triage', purpose: 'Find the owner and draft a handoff.', role: 'Correspondent', says: ['support triage', 'triage a request'],
      tasks: [['Classify the request', 'lead'], ['Investigate the issue', 'Hacker'], ['Draft the handoff', 'Correspondent']],
      deliver: [['report', ['md']]], sources: 2, reviews: 1, minutes: 30,
      evidence: 'The handoff names an owner and either a supported answer or the question that needs clarification.',
    },
    {
      id: 'compare-proposals', name: 'Compare proposals', purpose: 'Weigh alternatives and record dissent.', role: 'Researcher', says: ['compare proposals', 'compare options'],
      tasks: [['Document the alternatives', 'lead'], ['Challenge assumptions', 'Reviewer'], ['Write the decision brief', 'Recorder']],
      deliver: [['report', ['md']], ['database', ['csv']]], sources: 4, reviews: 2, minutes: 60,
      evidence: 'The comparison uses the same criteria for each option and records the strongest unresolved objection.',
    },
    {
      id: 'fact-check', name: 'Fact check', purpose: 'Trace claims to sources and verdicts.', role: 'Researcher', says: ['fact check', 'fact-check', 'audit claims'],
      tasks: [['List verifiable claims', 'lead'], ['Record source evidence', 'Recorder'], ['Revise disputed claims', 'Reviewer']],
      deliver: [['report', ['md']], ['database', ['csv']]], sources: 3, reviews: 1, minutes: 45,
      evidence: 'Each claim has a source and a verdict, or is marked unresolved in the claim ledger.',
    },
    {
      id: 'meeting-brief', name: 'Meeting brief', purpose: 'Gather decisions, blockers and owners.', role: 'Correspondent', says: ['meeting brief', 'meeting prep'],
      tasks: [['Frame the decisions', 'lead'], ['Gather prior decisions', 'Researcher'], ['List blockers and owners', 'Recorder']],
      deliver: [['documentation', ['md']]], sources: 2, reviews: 1, minutes: 30,
      evidence: 'The meeting brief identifies the decisions needed, their owners and missing inputs.',
    },
    {
      id: 'implementation-plan', name: 'Implementation plan', purpose: 'Map affected files and verification steps.', role: 'Hacker', says: ['implementation plan', 'plan a change'],
      tasks: [['Map affected components', 'lead'], ['Trace dependencies', 'Researcher'], ['Review verification steps', 'Reviewer']],
      deliver: [['documentation', ['md']]], sources: 3, reviews: 1, minutes: 45,
      evidence: 'The plan names affected files, orders the changes and gives a verification step for each change.',
    },
  ];
  return {catalog, find: (id: unknown) => catalog.find(template => template.id === id)};
})();
