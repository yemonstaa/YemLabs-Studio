import type { LaunchMode, ReasoningEffort } from './contracts.ts'

const complexWork = /\b(?:root cause|concurren\w*|race condition|deadlock|system design|multi[- ](?:service|step|repo|tenant)|cross[- ](?:repo|service)|production incident|data loss|performance bottleneck|distributed system)\b/i
const riskyWork = /\b(?:implement|design|migrat\w*|audit|fix|review|plan|refactor|integrat\w*|upgrad\w*)\b.*\b(?:architecture|authentication|authorization|database schema|billing|payments|encryption|production deployment|security|data migration|multiple services)\b/i
const simpleAsk = /^(?:(?:please|can you|could you|would you|help me)\s+)*(?:hi\b|hello\b|hey\b|thanks\b|thank you\b|good (?:morning|evening)\b|(?:just )?(?:a )?(?:quick )?chat\b|(?:let'?s|want to) (?:talk|chat)\b|what (?:is|are|does)\b|define\b|summari[sz]e\b|rephras\w*\b|translat\w*\b|proofread\b|brainstorm\b|explain\b|(?:write|draft)\s+(?:a\s+)?(?:short |quick |simple )?(?:e-?mail|message|note|caption|one[- ]liner|one sentence)\b)/i
const multipleSteps = /\b(?:then|step by step|trade[- ]offs|end[- ]to[- ]end|across the codebase|compare|(?:and|also)\s+(?:fix|implement|update|test|verify|review|migrat\w*))\b/i
const smallEdit = /\b(?:fix|change|update|correct|rename|replace)\b.{0,30}\b(?:typo|spelling|label|heading|caption|button text|one line)\b/i

export function estimateEffort(task: string, mode: LaunchMode): { effort: ReasoningEffort; reason: string } {
  const text = task.trim().replace(/\s+/g, ' ')
  if (!text) return mode === 'chat'
    ? { effort: 'low', reason: 'Good for conversation and quick answers.' }
    : { effort: 'medium', reason: 'A balanced starting point until you describe the task.' }
  if (complexWork.test(text) || riskyWork.test(text)) {
    return { effort: 'high', reason: 'The task describes complex work or a change that needs careful checking.' }
  }
  if (text.length > 600 || multipleSteps.test(text)) {
    return { effort: 'medium', reason: 'The task includes several steps or a longer brief.' }
  }
  if (simpleAsk.test(text) || (text.length <= 180 && (mode === 'chat' || smallEdit.test(text)))) {
    return { effort: 'low', reason: 'Good for conversation and quick, focused tasks.' }
  }
  return { effort: 'medium', reason: 'A balanced choice for implementation, debugging, or unclear scope.' }
}

