import { randomUUID } from 'node:crypto';
import {
  isOrcaPeerDeliveryItem,
  isUncertainPeerSteerItem,
  type AgentInputQueuedMessage,
  type OrcaPeerMessageKind,
} from '../../shared/agentInputQueue.js';
import type {
  OrcaPeerCollabStore,
  OrcaReviewNoticeDeliveryState,
  OrcaReviewNoticeRecipientRole,
  OrcaReviewNoticeStoredReceipt,
  OrcaTeamLinkDecisionSource,
  OrcaTeamLinkRecord,
  OrcaTeamMessageChannelKind,
  OrcaTeamMessageDeliveryMode,
  OrcaTeamMessageRecord,
} from '../localDb/orcaPeerCollabStore.js';
import {
  getActiveTeamByLead,
  getTeamById,
  getTeamByWorkerSession,
  listWorkersByTeamIncludingArchived,
} from '../localDb/orcaTeamStore.js';
import type { AgentInputCoordinator } from './agent-input-coordinator.js';
import type { DispatchOrcaInterAgentMessageResult } from './orcaInterAgentDispatcher.js';
import { isOrcaPeerCollabEnabled } from './orcaPeerCollabMode.js';
import {
  evaluateOrcaTurnAttribution,
  resolveEnteredLeadAssignmentIds,
  type ActiveTurnDeliveredSnapshot,
  type ExplicitTurnReply,
} from './orcaTurnAttribution.js';

export interface OrcaPeerTeamMemberContext {
  teamId: string;
  leadSessionId: string;
  role: 'lead' | 'worker';
  workerId?: string;
  workerLabel?: string;
  workerStatus?: string;
  isRemote?: boolean;
  supportsPeerCollab?: boolean;
}

export interface OrcaPeerTeamRosterWorker {
  workerId: string;
  sessionId: string;
  label: string;
  status: string;
  isRemote: boolean;
  supportsPeerCollab: boolean;
}

export interface OrcaPeerTeamRoster {
  teamId: string;
  leadSessionId: string;
  status: string;
  workers: OrcaPeerTeamRosterWorker[];
}

export interface OrcaPeerVoidNotice {
  teamId: string;
  messageId: string;
  senderSessionId: string;
  recipientSessionId: string;
  reasonCode: string;
  reasonMessage: string;
}

export interface OrcaPeerHostNoticeParams {
  targetSessionId: string;
  targetRole?: 'lead' | 'worker';
  clientId: string;
  rawContent: string;
  agentText: string;
  senderLabel: string;
  senderSessionId?: string;
  workerId?: string;
  context: string;
}

export interface OrcaReviewNoticeRecipientReceipt {
  recipient: OrcaReviewNoticeRecipientRole;
  targetSessionId: string;
  clientId: string;
  state: OrcaReviewNoticeDeliveryState;
  queuePosition: number | null;
  held?: boolean;
  deduplicated: boolean;
  errorCode: string | null;
  updatedAt: number | null;
}

export interface OrcaPendingReviewNoticeResult {
  reviewKey: string;
  reportId: string;
  reportMessageId: string;
  correctionId: string;
  correctsMessageId: string | null;
  summary: string;
  lead: OrcaReviewNoticeRecipientReceipt;
  reporter: OrcaReviewNoticeRecipientReceipt;
}

export interface OrcaPeerPendingReportReview {
  report: OrcaTeamMessageRecord;
  pendingCorrections: OrcaTeamMessageRecord[];
  resolvedByReportId: string | null;
  receiptsByCorrectionId?: Record<
    string,
    {
      lead: OrcaReviewNoticeRecipientReceipt;
      reporter: OrcaReviewNoticeRecipientReceipt;
    }
  >;
}

export interface OrcaWorkerTurnPeerEvaluation {
  enabled: boolean;
  enteredLeadAssignmentIds: string[];
  resumedLeadAssignmentIds: string[];
  waitingLeadAssignmentIds: string[];
  uncertainLeadAssignmentIds: string[];
  suppressedReaskQuestionIds: string[];
  notifiedMissingReplyQuestionIds: string[];
  notifiedMutualWaitKeys: string[];
  isPurePeerTurn: boolean;
}

export interface OrcaPeerCollabStartupRecoveryResult {
  enabled: boolean;
  teamIds: string[];
  restoredSessions: string[];
  resumedSessions: string[];
  notifiedVoidMessageIds: string[];
  notifiedReviewKeys: string[];
  reviewNoticeReceipts: OrcaPendingReviewNoticeResult[];
  notifiedWaitKeys: string[];
  notifiedMutualWaitKeys: string[];
}

export interface OrcaPeerHotOffResult {
  voidedMessages: OrcaTeamMessageRecord[];
  notifiedWaitQuestionIds: string[];
}

export interface OrcaPeerOwnQueuedMessageView {
  messageId: string;
  requestId: string;
  position: number;
  status: string;
  revision: number;
  body: string;
  editable: boolean;
  cancellable: boolean;
  mergeable: boolean;
  consuming: boolean;
  uncertain: boolean;
}

export interface OrcaPeerCollabHubDeps {
  store: OrcaPeerCollabStore;
  isEnabled?: () => boolean;
  resolveTeamContext: (sessionId: string) => Promise<OrcaPeerTeamMemberContext | null>;
  resolveTeamById: (teamId: string) => Promise<OrcaPeerTeamRoster | null>;
  getCoordinator: () => AgentInputCoordinator | null;
  dispatchPeerMessage: (params: {
    targetSessionId: string;
    senderSessionId: string;
    senderWorkerId?: string;
    senderLabel: string;
    messageId: string;
    linkEpoch: number;
    messageKind: OrcaPeerMessageKind;
    expectsReply: boolean;
    replyToMessageIds?: string[];
    correctsMessageId?: string;
    assignmentId?: string | null;
    body: string;
    delivery: OrcaTeamMessageDeliveryMode;
  }) => Promise<DispatchOrcaInterAgentMessageResult>;
  awaitQueuePersistence?: (sessionId: string) => Promise<void>;
  notifyVoidedMessages?: (notices: OrcaPeerVoidNotice[]) => void | Promise<void>;
  dispatchHostNotice?: (params: OrcaPeerHostNoticeParams) => Promise<DispatchOrcaInterAgentMessageResult>;
  isSessionWorking?: (sessionId: string) => boolean;
  resumeWorkerQueueForRecovery?: (sessionId: string) => boolean;
  now?: () => number;
}

export type OrcaPeerAuthVerdict =
  | { allowed: true }
  | { allowed: false; errorCode: 'NOT_AUTHORIZED'; message: string };

export interface OrcaPeerCollabHub {
  isEnabled(): boolean;
  setTeamLinks(params: {
    teamId: string;
    actor: OrcaTeamLinkDecisionSource;
    changes: Array<{
      memberASessionId: string;
      memberBSessionId: string;
      action: 'connect' | 'disconnect';
    }>;
  }): Promise<
    | { ok: true; links: OrcaTeamLinkRecord[]; voidedMessages: OrcaTeamMessageRecord[] }
    | { ok: false; errorCode: string; message: string; lockedPair?: [string, string] }
  >;
  listTeamLinks(params: {
    teamId: string;
    memberSessionId?: string;
    activeOnly?: boolean;
  }): Promise<{ ok: true; links: OrcaTeamLinkRecord[] } | { ok: false; errorCode: string; message: string; links: [] }>;
  sendPeerMessage(params: {
    teamId?: string;
    senderSessionId: string;
    recipientSessionId: string;
    requestId: string;
    messageKind?: OrcaPeerMessageKind;
    expectsReply?: boolean;
    replyToMessageId?: string;
    replyToMessageIds?: string[];
    correctsMessageId?: string;
    assignmentId?: string | null;
    body: string;
    delivery?: OrcaTeamMessageDeliveryMode;
  }): Promise<
    | {
        ok: true;
        deduplicated: boolean;
        message: OrcaTeamMessageRecord;
        effectiveMessage: OrcaTeamMessageRecord;
        dispatchMode?: 'dispatched' | 'queued' | 'steered';
        steerFallbackReason?: string;
      }
    | {
        ok: false;
        deduplicated?: boolean;
        retryable?: boolean;
        errorCode: string;
        message: string;
        record?: OrcaTeamMessageRecord;
        effectiveMessage?: OrcaTeamMessageRecord;
        existingMessage?: OrcaTeamMessageRecord;
      }
  >;
  recordLeadReportAdoption(params: {
    teamId: string;
    reporterSessionId: string;
    leadSessionId: string;
    reportId: string;
    adoptedMessageIds: string[];
    correctsMessageId?: string;
    summary?: string;
  }): Promise<
    | { ok: true; deduplicated: boolean; message: OrcaTeamMessageRecord }
    | { ok: false; errorCode: string; message: string; existingMessage?: OrcaTeamMessageRecord }
  >;
  getLeadReportAdoption(params: {
    teamId: string;
    reportId: string;
  }): Promise<{
    ok: boolean;
    errorCode?: string;
    report: OrcaTeamMessageRecord | null;
    adoptedMessages: OrcaTeamMessageRecord[];
    correctionsByAdoptedId: Record<string, OrcaTeamMessageRecord[]>;
  }>;
  getPeerQueueStatus(params: {
    callerSessionId: string;
    targetSessionId: string;
  }): Promise<
    | {
        ok: true;
        targetSessionId: string;
        totalQueuedCount: number;
        ownQueuedCount: number;
        otherQueuedCount: number;
        ownMessages: OrcaPeerOwnQueuedMessageView[];
      }
    | { ok: false; errorCode: string; message: string }
  >;
  editPeerQueuedMessage(params: {
    callerSessionId: string;
    targetSessionId: string;
    messageId: string;
    body: string;
    expectedRevision?: number;
  }): Promise<
    | { ok: true; message: OrcaTeamMessageRecord }
    | { ok: false; errorCode: string; message: string; record?: OrcaTeamMessageRecord }
  >;
  cancelPeerQueuedMessage(params: {
    callerSessionId: string;
    targetSessionId: string;
    messageId: string;
  }): Promise<
    | { ok: true; message: OrcaTeamMessageRecord }
    | { ok: false; errorCode: string; message: string; record?: OrcaTeamMessageRecord }
  >;
  mergePeerQueuedMessages(params: {
    callerSessionId: string;
    targetSessionId: string;
    messageIds: string[];
    mergedBody: string;
  }): Promise<
    | { ok: true; survivor: OrcaTeamMessageRecord; absorbed: OrcaTeamMessageRecord[] }
    | { ok: false; errorCode: string; message: string }
  >;
  verifyRestoredPeerQueueItems(
    sessionId: string,
    items: readonly AgentInputQueuedMessage[],
  ): Promise<Map<string, { action: 'allow'; updatedText?: string } | { action: 'discard'; reason: string } | { action: 'keep' }>>;
  validatePeerDequeue(
    sessionId: string,
    item: AgentInputQueuedMessage,
    mode: 'turn' | 'steer',
  ): Promise<{ action: 'allow'; updatedText?: string } | { action: 'discard'; reason: string } | { action: 'defer'; reason: string }>;
  confirmPeerMessageDelivered(params: {
    sessionId: string;
    item: AgentInputQueuedMessage;
    mode: 'turn' | 'steer' | 'reconcile';
  }): Promise<void>;
  markPeerMessageUncertain(params: {
    sessionId: string;
    item: AgentInputQueuedMessage;
    errorCode?: string;
    errorMessage?: string;
  }): Promise<void>;
  reconcileUndispatchedPeerMessage(params: {
    sessionId: string;
    item: AgentInputQueuedMessage;
  }): Promise<void>;
  flushPendingVoidNotices(params?: {
    teamId?: string;
    limit?: number;
  }): Promise<{ notifiedMessageIds: string[] }>;
  handleWorkerArchivedOrRemoved(params: {
    teamId?: string;
    workerSessionId: string;
    reasonCode?: string;
    reasonMessage?: string;
  }): Promise<{ voidedMessages: OrcaTeamMessageRecord[] }>;
  listTeamMessages(params: {
    teamId: string;
    callerSessionId: string;
    channelKind?: OrcaTeamMessageChannelKind;
    limit?: number;
    summaryMaxChars?: number;
  }): Promise<
    | { ok: true; messages: OrcaTeamMessageRecord[] }
    | { ok: false; errorCode: string; message: string; messages: [] }
  >;
  getTeamMessageDetail(params: {
    teamId: string;
    messageId: string;
    callerSessionId: string;
  }): Promise<
    | { ok: true; message: OrcaTeamMessageRecord }
    | { ok: false; errorCode: string; message: string; record?: OrcaTeamMessageRecord }
  >;
  listPendingReportReviews(params: {
    teamId: string;
    reportId?: string;
  }): Promise<{ ok: boolean; errorCode?: string; reviews: OrcaPeerPendingReportReview[] }>;
  flushPendingReviewNotices(params?: {
    teamId?: string;
  }): Promise<{ notifiedReviewKeys: string[]; receipts: OrcaPendingReviewNoticeResult[] }>;
  resolveTurnLeadAssignments(params: {
    sessionId: string;
    deliveredTurn: ActiveTurnDeliveredSnapshot | null;
    teamId?: string;
    maxAttempts?: number;
  }): Promise<{
    provenanceComplete: boolean;
    lookupFailed: boolean;
    enteredLeadAssignmentIds: string[];
    resumedLeadAssignmentIds: string[];
    participatingLeadAssignmentIds: string[];
  }>;
  evaluateWorkerTurnPeerState(params: {
    sessionId: string;
    deliveredTurn?: ActiveTurnDeliveredSnapshot | null;
    finalText: string;
    status: 'done' | 'error';
    turnKey?: string;
  }): Promise<OrcaWorkerTurnPeerEvaluation>;
  recoverPeerCollabOnStartup(params?: {
    teamId?: string;
  }): Promise<OrcaPeerCollabStartupRecoveryResult>;
  handlePeerCollabHotDisabled(params: {
    teamId: string;
  }): Promise<OrcaPeerHotOffResult>;
  authorizeSessionQueueRead(targetSessionId: string, callerSessionId?: string): Promise<OrcaPeerAuthVerdict>;
  authorizeOrdinarySessionSend(targetSessionId: string, callerSessionId?: string): Promise<OrcaPeerAuthVerdict>;
}

function isWorkerActiveStatus(status: string | undefined): boolean {
  return status !== 'archived' && status !== 'closed' && status !== 'deleted';
}

function normalizeReplyIds(single?: string, list?: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of [...(single ? [single] : []), ...(list ?? [])]) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function peerMessageIdOf(item: AgentInputQueuedMessage): string {
  return item.orcaPeerDelivery?.teamMessageId ?? item.clientId;
}

const REVIEW_NOTICE_SUMMARY_MAX_CHARS = 160;

function formatBoundedReviewSummary(raw: string, maxChars = REVIEW_NOTICE_SUMMARY_MAX_CHARS): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '(empty)';
  const chars = Array.from(collapsed);
  if (chars.length <= maxChars) return collapsed;
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join('').trimEnd()}…`;
}

function isInvalidatedPeerMessageStatus(status: string): boolean {
  return status === 'cancelled' || status === 'merged' || status === 'voided_disconnected';
}

function peerRawBodyOf(item: AgentInputQueuedMessage): string {
  if (item.origin?.kind === 'orca' && typeof item.origin.displayText === 'string') {
    return item.origin.displayText;
  }
  return item.text;
}

export function createOrcaPeerCollabHub(deps: OrcaPeerCollabHubDeps): OrcaPeerCollabHub {
  const checkEnabled = (): boolean => (deps.isEnabled ?? isOrcaPeerCollabEnabled)();
  const now = (): number => (deps.now ?? Date.now)();
  const pendingDeliveryConfirmations = new Map<
    string,
    { messageId: string; mergedMessageIds?: string[]; confirmedAt: number }
  >();
  const inFlightPeerDispatches = new Set<string>();
  const inFlightVoidNoticeIds = new Set<string>();
  const inFlightCorrectionReviewEmits = new Set<string>();
  const inFlightHostNotices = new Map<string, Promise<HostNoticeDeliveryResult>>();
  const deliveredHostNoticeKeys = new Set<string>();
  const unknownHostNoticeKeys = new Set<string>();
  const notifiedMissingReplyIds = new Set<string>();

  type HostNoticeDeliveryResult =
    | {
        ok: true;
        deduplicated: boolean;
        state: 'queued' | 'active' | 'accepted' | 'skipped_inactive';
        skippedInactive?: boolean;
        mode?: 'dispatched' | 'queued' | 'steered';
        queuePosition?: number | null;
        held?: boolean;
      }
    | {
        ok: false;
        state: 'rejected' | 'unknown';
        errorCode: string;
        deliveryUnknown?: boolean;
      };

  type OutgoingPeerWaitState =
    | 'none'
    | 'closed'
    | 'request_uncertain'
    | 'reply_uncertain'
    | 'answered_accepted'
    | 'reply_queued'
    | 'awaiting_reply';

  function pairKey(a: string, b: string): string {
    return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
  }

  function isSessionCurrentlyWorking(sessionId: string, excludingSessionId?: string): boolean {
    if (excludingSessionId && sessionId === excludingSessionId) return false;
    if (deps.isSessionWorking?.(sessionId)) return true;
    const coordinator = deps.getCoordinator();
    return coordinator ? Boolean(coordinator.getProjection(sessionId).turnInProgress) : false;
  }

  const CLOSURE_NOTICE_PREFIXES = [
    'orca-peer-noreply:',
    'orca-peer-archived:',
    'orca-peer-hotoff:',
  ] as const;

  const ALL_WAIT_NOTICE_PREFIXES = [
    'orca-peer-void:',
    'orca-peer-noreply:',
    'orca-peer-archived:',
    'orca-peer-hotoff:',
    'orca-peer-mutual:',
  ] as const;

  function parseNoticeQuestionIds(clientId: string, prefixes: readonly string[]): string[] {
    for (const prefix of prefixes) {
      if (!clientId.startsWith(prefix)) continue;
      const rest = clientId.slice(prefix.length).split(':')[0] ?? '';
      return rest.split(',').map((part) => part.trim()).filter(Boolean);
    }
    return [];
  }

  function sessionHasPendingQueueWork(sessionId: string): boolean {
    const coordinator = deps.getCoordinator();
    if (!coordinator) return false;
    return coordinator.hasQueuedItemWhere(
      sessionId,
      (item) => !isUncertainPeerSteerItem(item),
    );
  }

  function hasQueuedClosureNoticeForQuestion(
    senderSessionId: string,
    questionId: string,
    canonicalId: (id: string) => string,
  ): boolean {
    const coordinator = deps.getCoordinator();
    if (!coordinator) return false;
    const canonQ = canonicalId(questionId);
    return coordinator.hasQueuedItemWhere(senderSessionId, (item) => {
      const covered = parseNoticeQuestionIds(item.clientId, CLOSURE_NOTICE_PREFIXES);
      return covered.some((id) => id === questionId || canonicalId(id) === canonQ);
    });
  }

  function hasActiveClosureNoticeForQuestion(
    senderSessionId: string,
    questionId: string,
    canonicalId: (id: string) => string,
  ): boolean {
    const coordinator = deps.getCoordinator();
    if (!coordinator) return false;
    const canonQ = canonicalId(questionId);
    return coordinator.getActiveInputClientIds(senderSessionId).some((clientId) => {
      const covered = parseNoticeQuestionIds(clientId, CLOSURE_NOTICE_PREFIXES);
      return covered.some((id) => id === questionId || canonicalId(id) === canonQ);
    });
  }

  function findQueuedNoticeEntry(
    coordinator: AgentInputCoordinator | null,
    sessionId: string,
    clientId: string,
  ): { found: boolean; position: number | null; held: boolean; uncertain: boolean } {
    if (!coordinator) return { found: false, position: null, held: false, uncertain: false };
    const pendingQueue = coordinator.getQueueControlSnapshot(sessionId).pendingQueue;
    const idx = pendingQueue.findIndex((item) => item.clientId === clientId);
    if (idx < 0) return { found: false, position: null, held: false, uncertain: false };
    const item = pendingQueue[idx]!;
    return {
      found: true,
      position: idx + 1,
      held: Boolean(item.held),
      uncertain: isUncertainPeerSteerItem(item),
    };
  }

  async function inspectReviewNoticeRecipientReceipt(params: {
    recipient: OrcaReviewNoticeRecipientRole;
    targetSessionId: string;
    clientId: string;
    stored?: OrcaReviewNoticeStoredReceipt;
  }): Promise<OrcaReviewNoticeRecipientReceipt> {
    const dedupeKey = `${params.targetSessionId}::${params.clientId}`;
    const coordinator = deps.getCoordinator();
    const targetCtx = await deps.resolveTeamContext(params.targetSessionId).catch(() => null);
    const inactiveWorker = Boolean(targetCtx?.role === 'worker' && !isWorkerActiveStatus(targetCtx.workerStatus));
    let receiptBackendState: 'unconfigured' | 'absent' | 'removed' | 'read-error' | null = null;

    if (coordinator) {
      let restoreFailed = false;
      try {
        await coordinator.ensureQueueRestored(params.targetSessionId);
      } catch {
        restoreFailed = true;
      }
      if (!restoreFailed) {
        if (coordinator.getActiveInputClientIds(params.targetSessionId).includes(params.clientId)) {
          return {
            recipient: params.recipient,
            targetSessionId: params.targetSessionId,
            clientId: params.clientId,
            state: 'active',
            queuePosition: null,
            deduplicated: false,
            errorCode: null,
            updatedAt: params.stored?.updatedAt ?? null,
          };
        }
        const queuedInfo = findQueuedNoticeEntry(coordinator, params.targetSessionId, params.clientId);
        if (queuedInfo.found) {
          return {
            recipient: params.recipient,
            targetSessionId: params.targetSessionId,
            clientId: params.clientId,
            state: queuedInfo.uncertain ? 'unknown' : 'queued',
            queuePosition: queuedInfo.position,
            ...(queuedInfo.held ? { held: true } : {}),
            deduplicated: false,
            errorCode: queuedInfo.uncertain ? 'DELIVERY_UNKNOWN' : null,
            updatedAt: params.stored?.updatedAt ?? null,
          };
        }
        const receipt = await coordinator.checkPeerDeliveryReceipt(params.targetSessionId, params.clientId);
        if (receipt === 'accepted' || receipt === 'merged') {
          return {
            recipient: params.recipient,
            targetSessionId: params.targetSessionId,
            clientId: params.clientId,
            state: 'accepted',
            queuePosition: null,
            deduplicated: false,
            errorCode: null,
            updatedAt: params.stored?.updatedAt ?? null,
          };
        }
        if (receipt === 'uncertain') {
          return {
            recipient: params.recipient,
            targetSessionId: params.targetSessionId,
            clientId: params.clientId,
            state: 'unknown',
            queuePosition: null,
            deduplicated: false,
            errorCode: 'DELIVERY_UNKNOWN',
            updatedAt: params.stored?.updatedAt ?? null,
          };
        }
        if (receipt === 'read-error') {
          if (params.stored?.state === 'accepted') {
            return {
              recipient: params.recipient,
              targetSessionId: params.targetSessionId,
              clientId: params.clientId,
              state: 'accepted',
              queuePosition: null,
              deduplicated: false,
              errorCode: null,
              updatedAt: params.stored.updatedAt,
            };
          }
          return {
            recipient: params.recipient,
            targetSessionId: params.targetSessionId,
            clientId: params.clientId,
            state: 'unknown',
            queuePosition: null,
            deduplicated: false,
            errorCode: 'RECEIPT_UNAVAILABLE',
            updatedAt: params.stored?.updatedAt ?? null,
          };
        }
        receiptBackendState = receipt;
      } else {
        if (params.stored?.state === 'accepted') {
          return {
            recipient: params.recipient,
            targetSessionId: params.targetSessionId,
            clientId: params.clientId,
            state: 'accepted',
            queuePosition: null,
            deduplicated: false,
            errorCode: null,
            updatedAt: params.stored.updatedAt,
          };
        }
        return {
          recipient: params.recipient,
          targetSessionId: params.targetSessionId,
          clientId: params.clientId,
          state: 'unknown',
          queuePosition: null,
          deduplicated: false,
          errorCode: 'RESTORE_FAILED',
          updatedAt: params.stored?.updatedAt ?? null,
        };
      }
    }

    if (params.stored) {
      if (params.stored.state === 'accepted' || params.stored.state === 'unknown' || params.stored.state === 'rejected') {
        return {
          recipient: params.recipient,
          targetSessionId: params.targetSessionId,
          clientId: params.clientId,
          state: params.stored.state,
          queuePosition: null,
          deduplicated: false,
          errorCode: params.stored.errorCode ?? null,
          updatedAt: params.stored.updatedAt,
        };
      }
      if (params.stored.state === 'skipped_inactive') {
        return {
          recipient: params.recipient,
          targetSessionId: params.targetSessionId,
          clientId: params.clientId,
          state: 'skipped_inactive',
          queuePosition: null,
          deduplicated: false,
          errorCode: null,
          updatedAt: params.stored.updatedAt,
        };
      }
      if (receiptBackendState === null || receiptBackendState === 'unconfigured') {
        return {
          recipient: params.recipient,
          targetSessionId: params.targetSessionId,
          clientId: params.clientId,
          state: params.stored.state,
          queuePosition: null,
          deduplicated: false,
          errorCode: params.stored.errorCode ?? null,
          updatedAt: params.stored.updatedAt,
        };
      }
    }

    if (unknownHostNoticeKeys.has(dedupeKey)) {
      return {
        recipient: params.recipient,
        targetSessionId: params.targetSessionId,
        clientId: params.clientId,
        state: 'unknown',
        queuePosition: null,
        deduplicated: false,
        errorCode: 'DELIVERY_UNKNOWN',
        updatedAt: null,
      };
    }

    if (inactiveWorker) {
      return {
        recipient: params.recipient,
        targetSessionId: params.targetSessionId,
        clientId: params.clientId,
        state: 'skipped_inactive',
        queuePosition: null,
        deduplicated: false,
        errorCode: null,
        updatedAt: null,
      };
    }

    return {
      recipient: params.recipient,
      targetSessionId: params.targetSessionId,
      clientId: params.clientId,
      state: 'not_sent',
      queuePosition: null,
      deduplicated: false,
      errorCode: null,
      updatedAt: null,
    };
  }

  async function deliverHostNoticeOnce(
    params: OrcaPeerHostNoticeParams & { storedReceipt?: OrcaReviewNoticeStoredReceipt },
  ): Promise<HostNoticeDeliveryResult> {
    if (!deps.dispatchHostNotice) {
      return { ok: false, state: 'rejected', errorCode: 'HOST_NOTICE_DISPATCH_UNCONFIGURED' };
    }
    const dedupeKey = `${params.targetSessionId}::${params.clientId}`;
    const existing = inFlightHostNotices.get(dedupeKey);
    if (existing) return existing;

    const run = (async (): Promise<HostNoticeDeliveryResult> => {
      const targetCtx = await deps.resolveTeamContext(params.targetSessionId).catch(() => null);
      if (targetCtx?.role === 'worker' && !isWorkerActiveStatus(targetCtx.workerStatus)) {
        if (params.storedReceipt?.state === 'accepted') {
          deliveredHostNoticeKeys.add(dedupeKey);
          return { ok: true, deduplicated: true, state: 'accepted', mode: 'dispatched', queuePosition: null };
        }
        return { ok: true, deduplicated: false, skippedInactive: true, state: 'skipped_inactive', queuePosition: null };
      }
      const resolvedTargetRole = params.targetRole ?? targetCtx?.role;
      let resolvedSenderSessionId = params.senderSessionId;
      if (!resolvedSenderSessionId && targetCtx) {
        if (targetCtx.role === 'worker') {
          resolvedSenderSessionId = targetCtx.leadSessionId;
        } else if (targetCtx.role === 'lead') {
          const roster = await deps.resolveTeamById(targetCtx.teamId).catch(() => null);
          resolvedSenderSessionId = roster?.workers.find((w) => isWorkerActiveStatus(w.status))?.sessionId;
        }
      }

      const coordinator = deps.getCoordinator();
      if (coordinator) {
        try {
          await coordinator.ensureQueueRestored(params.targetSessionId);
        } catch {
          return { ok: false, state: 'rejected', errorCode: 'RESTORE_FAILED' };
        }
        if (coordinator.getActiveInputClientIds(params.targetSessionId).includes(params.clientId)) {
          deliveredHostNoticeKeys.add(dedupeKey);
          unknownHostNoticeKeys.delete(dedupeKey);
          return { ok: true, deduplicated: true, state: 'active', mode: 'dispatched', queuePosition: null };
        }
        const queuedInfo = findQueuedNoticeEntry(coordinator, params.targetSessionId, params.clientId);
        if (queuedInfo.found) {
          if (queuedInfo.uncertain) {
            unknownHostNoticeKeys.add(dedupeKey);
            return { ok: false, state: 'unknown', errorCode: 'DELIVERY_UNKNOWN', deliveryUnknown: true };
          }
          deliveredHostNoticeKeys.add(dedupeKey);
          unknownHostNoticeKeys.delete(dedupeKey);
          return {
            ok: true,
            deduplicated: true,
            state: 'queued',
            mode: 'queued',
            queuePosition: queuedInfo.position,
            ...(queuedInfo.held ? { held: true } : {}),
          };
        }
        const receipt = await coordinator.checkPeerDeliveryReceipt(params.targetSessionId, params.clientId);
        if (receipt === 'accepted' || receipt === 'merged') {
          deliveredHostNoticeKeys.add(dedupeKey);
          unknownHostNoticeKeys.delete(dedupeKey);
          return { ok: true, deduplicated: true, state: 'accepted', mode: 'dispatched', queuePosition: null };
        }
        if (receipt === 'uncertain') {
          unknownHostNoticeKeys.add(dedupeKey);
          return { ok: false, state: 'unknown', errorCode: 'DELIVERY_UNKNOWN', deliveryUnknown: true };
        }
        if (receipt === 'read-error') {
          return { ok: false, state: 'rejected', errorCode: 'RECEIPT_UNAVAILABLE' };
        }
      }

      if (params.storedReceipt?.state === 'unknown' || unknownHostNoticeKeys.has(dedupeKey)) {
        unknownHostNoticeKeys.add(dedupeKey);
        return {
          ok: false,
          state: 'unknown',
          errorCode: params.storedReceipt?.errorCode ?? 'DELIVERY_UNKNOWN',
          deliveryUnknown: true,
        };
      }

      if (params.storedReceipt?.state === 'accepted') {
        deliveredHostNoticeKeys.add(dedupeKey);
        return { ok: true, deduplicated: true, state: 'accepted', mode: 'dispatched', queuePosition: null };
      }

      if (deliveredHostNoticeKeys.has(dedupeKey)) {
        return { ok: true, deduplicated: true, state: 'accepted', mode: 'dispatched', queuePosition: null };
      }

      let res: DispatchOrcaInterAgentMessageResult;
      try {
        const { storedReceipt: _ignoredStoredReceipt, ...dispatchParams } = params;
        res = await deps.dispatchHostNotice!({
          ...dispatchParams,
          ...(resolvedTargetRole ? { targetRole: resolvedTargetRole } : {}),
          ...(resolvedSenderSessionId ? { senderSessionId: resolvedSenderSessionId } : {}),
        });
      } catch {
        return { ok: false, state: 'rejected', errorCode: 'DISPATCH_FAILED' };
      }

      if (res.ok) {
        if (res.mode === 'queued') {
          try {
            await deps.awaitQueuePersistence?.(params.targetSessionId);
          } catch {
            return { ok: false, state: 'rejected', errorCode: 'PERSIST_FAILED' };
          }
          const queuedInfo = findQueuedNoticeEntry(coordinator, params.targetSessionId, params.clientId);
          deliveredHostNoticeKeys.add(dedupeKey);
          unknownHostNoticeKeys.delete(dedupeKey);
          return {
            ok: true,
            deduplicated: false,
            state: 'queued',
            mode: 'queued',
            queuePosition: queuedInfo.position,
            ...(queuedInfo.held ? { held: true } : {}),
          };
        }
        deliveredHostNoticeKeys.add(dedupeKey);
        unknownHostNoticeKeys.delete(dedupeKey);
        return { ok: true, deduplicated: false, state: 'accepted', mode: res.mode, queuePosition: null };
      }

      const outcomeCode =
        'code' in res.dispatchOutcome
          ? res.dispatchOutcome.code
          : res.dispatchOutcome.reason;
      if (outcomeCode === 'DELIVERY_UNKNOWN' || res.steerFallbackReason === 'STEER_UNCERTAIN') {
        unknownHostNoticeKeys.add(dedupeKey);
        return { ok: false, state: 'unknown', errorCode: 'DELIVERY_UNKNOWN', deliveryUnknown: true };
      }
      return { ok: false, state: 'rejected', errorCode: outcomeCode };
    })();

    inFlightHostNotices.set(dedupeKey, run);
    try {
      return await run;
    } finally {
      if (inFlightHostNotices.get(dedupeKey) === run) {
        inFlightHostNotices.delete(dedupeKey);
      }
    }
  }

  function analyzeTeamPeerGraph(
    links: readonly OrcaTeamLinkRecord[],
    messages: readonly OrcaTeamMessageRecord[],
    closedByNoticeQuestionIds?: readonly string[],
  ) {
    const activeLinkEpochByPair = new Map<string, number>();
    for (const link of links) {
      if (link.status === 'active') {
        activeLinkEpochByPair.set(pairKey(link.memberASessionId, link.memberBSessionId), link.linkEpoch);
      }
    }
    const messagesById = new Map<string, OrcaTeamMessageRecord>();
    const indexById = new Map<string, number>();
    const reportBySenderRequest = new Map<string, OrcaTeamMessageRecord>();
    for (let i = 0; i < messages.length; i += 1) {
      const msg = messages[i]!;
      messagesById.set(msg.id, msg);
      indexById.set(msg.id, i);
      if (msg.channelKind === 'lead_report') {
        reportBySenderRequest.set(`${msg.senderSessionId}\u0000${msg.requestId}`, msg);
      }
    }

    const canonicalId = (id: string): string => {
      let cur = id;
      const seen = new Set<string>();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        const rec = messagesById.get(cur);
        if (!rec?.mergedIntoMessageId) break;
        cur = rec.mergedIntoMessageId;
      }
      return cur;
    };

    const closedByNoticeSet = new Set<string>();
    for (const qId of closedByNoticeQuestionIds ?? []) {
      closedByNoticeSet.add(qId);
      closedByNoticeSet.add(canonicalId(qId));
    }

    const repliesByQuestionId = new Map<string, OrcaTeamMessageRecord[]>();
    for (const msg of messages) {
      if (msg.channelKind !== 'peer' || msg.replyToMessageIds.length === 0) continue;
      for (const rawTargetId of msg.replyToMessageIds) {
        const canon = canonicalId(rawTargetId);
        const list = repliesByQuestionId.get(canon) ?? [];
        if (!list.includes(msg)) {
          list.push(msg);
          repliesByQuestionId.set(canon, list);
        }
      }
    }

    const classifyOutgoingWait = (
      q: OrcaTeamMessageRecord,
      deliveredReplyIds?: ReadonlySet<string>,
      deliveredNoticeIds?: ReadonlySet<string>,
      evaluatingSessionId?: string,
    ): OutgoingPeerWaitState => {
      if (q.channelKind !== 'peer' || !q.expectsReply) return 'none';
      if (
        q.deliveryStatus === 'cancelled'
        || q.deliveryStatus === 'rejected'
        || q.deliveryStatus === 'voided_disconnected'
        || q.deliveryStatus === 'merged'
      ) {
        return 'closed';
      }
      if (q.deliveryStatus === 'uncertain') return 'request_uncertain';
      const canonQ = canonicalId(q.id);
      const isEvaluatingSender = evaluatingSessionId !== undefined && evaluatingSessionId === q.senderSessionId;
      const inCurrentTurnNotice = Boolean(
        deliveredNoticeIds && (deliveredNoticeIds.has(q.id) || deliveredNoticeIds.has(canonQ)),
      );
      const activeNoticeInSenderTurn = hasActiveClosureNoticeForQuestion(q.senderSessionId, q.id, canonicalId);
      if (isEvaluatingSender && activeNoticeInSenderTurn && !inCurrentTurnNotice) {
        return 'reply_queued';
      }
      if (
        closedByNoticeSet.has(q.id)
        || closedByNoticeSet.has(canonQ)
        || inCurrentTurnNotice
        || activeNoticeInSenderTurn
      ) {
        return 'answered_accepted';
      }
      const replies = (repliesByQuestionId.get(canonQ) ?? []).filter(
        (r) => r.senderSessionId === q.recipientSessionId && r.recipientSessionId === q.senderSessionId,
      );
      if (isEvaluatingSender) {
        const activeInputs = deps.getCoordinator()?.getActiveInputClientIds(q.senderSessionId) ?? [];
        if (activeInputs.length > 0) {
          const activeSet = new Set(activeInputs);
          if (
            replies.some(
              (r) =>
                (activeSet.has(r.id) || activeSet.has(canonicalId(r.id)))
                && !(deliveredReplyIds && (deliveredReplyIds.has(r.id) || deliveredReplyIds.has(canonicalId(r.id)))),
            )
          ) {
            return 'reply_queued';
          }
        }
      }
      if (
        replies.some(
          (r) =>
            r.deliveryStatus === 'accepted'
            || r.deliveryStatus === 'delivered'
            || Boolean(deliveredReplyIds && (deliveredReplyIds.has(r.id) || deliveredReplyIds.has(canonicalId(r.id)))),
        )
      ) {
        return 'answered_accepted';
      }
      if (replies.some((r) => r.deliveryStatus === 'queued')) {
        return 'reply_queued';
      }
      if (hasQueuedClosureNoticeForQuestion(q.senderSessionId, q.id, canonicalId)) {
        return 'reply_queued';
      }
      if (replies.some((r) => r.deliveryStatus === 'uncertain')) {
        return 'reply_uncertain';
      }
      return 'awaiting_reply';
    };

    const correctionAncestors = (msg: OrcaTeamMessageRecord): Set<string> => {
      const ancestors = new Set<string>();
      let cur: OrcaTeamMessageRecord | undefined = msg;
      const visited = new Set<string>();
      while (cur?.correctsMessageId && !visited.has(cur.correctsMessageId)) {
        const targetId = cur.correctsMessageId;
        visited.add(targetId);
        ancestors.add(targetId);
        ancestors.add(canonicalId(targetId));
        cur = messagesById.get(targetId);
      }
      return ancestors;
    };

    const reportRevisionAncestors = (report: OrcaTeamMessageRecord): Set<string> => {
      const ancestors = new Set<string>();
      let cur: OrcaTeamMessageRecord | undefined = report;
      const visited = new Set<string>([report.id]);
      while (cur?.correctsMessageId) {
        const rawRef: string = cur.correctsMessageId;
        const target: OrcaTeamMessageRecord | undefined =
          messagesById.get(rawRef)
          ?? reportBySenderRequest.get(`${report.senderSessionId}\u0000${rawRef}`);
        if (
          !target
          || target.channelKind !== 'lead_report'
          || target.senderSessionId !== report.senderSessionId
          || visited.has(target.id)
        ) {
          break;
        }
        visited.add(target.id);
        ancestors.add(target.id);
        cur = target;
      }
      return ancestors;
    };

    const computePendingReportReviews = (reportIdFilter?: string): OrcaPeerPendingReportReview[] => {
      const leadReports = messages.filter((msg) => msg.channelKind === 'lead_report');
      const validCorrections = messages.filter(
        (msg) =>
          msg.channelKind === 'peer'
          && msg.messageKind === 'correction'
          && Boolean(msg.correctsMessageId)
          && (
            msg.deliveryStatus === 'queued'
            || msg.deliveryStatus === 'accepted'
            || msg.deliveryStatus === 'delivered'
          ),
      );
      const results: OrcaPeerPendingReportReview[] = [];
      for (const report of leadReports) {
        if (reportIdFilter && report.requestId !== reportIdFilter && report.id !== reportIdFilter) {
          continue;
        }
        if (report.adoptedMessageIds.length === 0) continue;
        const adoptedSet = new Set<string>();
        for (const id of report.adoptedMessageIds) {
          adoptedSet.add(id);
          adoptedSet.add(canonicalId(id));
        }
        const ownCovered = new Set<string>(adoptedSet);
        for (const id of adoptedSet) {
          const rec = messagesById.get(id);
          if (!rec) continue;
          for (const anc of correctionAncestors(rec)) {
            ownCovered.add(anc);
          }
        }
        const supersedingReports = leadReports.filter(
          (candidate) =>
            candidate.id !== report.id
            && candidate.senderSessionId === report.senderSessionId
            && reportRevisionAncestors(candidate).has(report.id),
        );
        const matchingCorrections: OrcaTeamMessageRecord[] = [];
        for (const corr of validCorrections) {
          if (ownCovered.has(corr.id) || ownCovered.has(canonicalId(corr.id))) {
            continue;
          }
          const ancestors = correctionAncestors(corr);
          let affects = false;
          for (const anc of ancestors) {
            if (adoptedSet.has(anc)) {
              affects = true;
              break;
            }
          }
          if (!affects) continue;
          const corrIdx = indexById.get(corr.id) ?? -1;
          const coveredByRevision = supersedingReports.some((rev) => {
            const revIdx = indexById.get(rev.id) ?? -1;
            const afterCorr = rev.createdAt > corr.createdAt || (rev.createdAt === corr.createdAt && revIdx > corrIdx);
            if (!afterCorr) return false;
            if (rev.adoptedMessageIds.length === 0) return true;
            const revAdopted = new Set<string>();
            for (const id of rev.adoptedMessageIds) {
              revAdopted.add(id);
              revAdopted.add(canonicalId(id));
            }
            if (revAdopted.has(corr.id) || revAdopted.has(canonicalId(corr.id))) {
              return true;
            }
            for (const adoptedId of revAdopted) {
              const adoptedRec = messagesById.get(adoptedId);
              if (adoptedRec && correctionAncestors(adoptedRec).has(corr.id)) {
                return true;
              }
            }
            for (const anc of ancestors) {
              if (revAdopted.has(anc)) {
                return false;
              }
            }
            return true;
          });
          if (!coveredByRevision) {
            matchingCorrections.push(corr);
          }
        }
        const latestSuperseding = supersedingReports.at(-1) ?? null;
        results.push({
          report,
          pendingCorrections: matchingCorrections,
          resolvedByReportId: matchingCorrections.length === 0 && latestSuperseding ? latestSuperseding.id : null,
        });
      }
      return results;
    };

    const buildWaitGraph = (
      roster: OrcaPeerTeamRoster | null,
      excludingWorkingSessionId?: string,
      deliveredReplyIds?: ReadonlySet<string>,
      deliveredNoticeIds?: ReadonlySet<string>,
    ) => {
      const activeWorkerSessions = new Set<string>(
        (roster?.workers ?? [])
          .filter((w) => isWorkerActiveStatus(w.status) && !w.isRemote)
          .map((w) => w.sessionId),
      );
      const edgesBySender = new Map<string, OrcaTeamMessageRecord[]>();
      const reverseSendersByRecipient = new Map<string, Set<string>>();
      const activeProgressNodes = new Set<string>();

      for (const sid of activeWorkerSessions) {
        if (isSessionCurrentlyWorking(sid, excludingWorkingSessionId) || sessionHasPendingQueueWork(sid)) {
          activeProgressNodes.add(sid);
        }
      }

      for (const msg of messages) {
        if (msg.channelKind !== 'peer' || !msg.expectsReply) continue;
        if (!activeWorkerSessions.has(msg.senderSessionId) || !activeWorkerSessions.has(msg.recipientSessionId)) {
          continue;
        }
        const activeEpoch = activeLinkEpochByPair.get(pairKey(msg.senderSessionId, msg.recipientSessionId));
        if (activeEpoch === undefined || msg.linkEpoch !== activeEpoch) continue;
        const wait = classifyOutgoingWait(msg, deliveredReplyIds, deliveredNoticeIds);
        if (wait === 'reply_queued') {
          activeProgressNodes.add(msg.senderSessionId);
          continue;
        }
        if (wait !== 'awaiting_reply') continue;
        if (
          msg.deliveryStatus === 'queued'
          || msg.deliveryStatus === 'pending'
          || msg.deliveryStatus === 'accepted'
          || msg.deliveryStatus === 'delivered'
        ) {
          if (msg.deliveryStatus === 'queued' || msg.deliveryStatus === 'pending') {
            activeProgressNodes.add(msg.recipientSessionId);
          }
          const list = edgesBySender.get(msg.senderSessionId) ?? [];
          list.push(msg);
          edgesBySender.set(msg.senderSessionId, list);
          let rev = reverseSendersByRecipient.get(msg.recipientSessionId);
          if (!rev) {
            rev = new Set();
            reverseSendersByRecipient.set(msg.recipientSessionId, rev);
          }
          rev.add(msg.senderSessionId);
        }
      }

      const canReachActive = new Set<string>(activeProgressNodes);
      const queue = [...activeProgressNodes];
      for (let i = 0; i < queue.length; i += 1) {
        const cur = queue[i]!;
        const parents = reverseSendersByRecipient.get(cur);
        if (!parents) continue;
        for (const parent of parents) {
          if (canReachActive.has(parent)) continue;
          canReachActive.add(parent);
          queue.push(parent);
        }
      }

      return { edgesBySender, canReachActive };
    };

    const detectIdleMutualWaitCycles = (
      roster: OrcaPeerTeamRoster | null,
      excludingWorkingSessionId?: string,
      deliveredReplyIds?: ReadonlySet<string>,
      deliveredNoticeIds?: ReadonlySet<string>,
    ): Array<{ members: string[]; questions: OrcaTeamMessageRecord[] }> => {
      const { edgesBySender, canReachActive } = buildWaitGraph(
        roster,
        excludingWorkingSessionId,
        deliveredReplyIds,
        deliveredNoticeIds,
      );

      const adj = new Map<string, string[]>();
      const allNodes = new Set<string>();
      for (const [sender, edges] of edgesBySender.entries()) {
        allNodes.add(sender);
        const nextSet = new Set<string>();
        for (const edge of edges) {
          if (edge.deliveryStatus !== 'accepted' && edge.deliveryStatus !== 'delivered') continue;
          allNodes.add(edge.recipientSessionId);
          nextSet.add(edge.recipientSessionId);
        }
        adj.set(sender, [...nextSet].sort());
      }

      let nextIndex = 0;
      const indices = new Map<string, number>();
      const lowlinks = new Map<string, number>();
      const stack: string[] = [];
      const onStack = new Set<string>();
      const sccs: string[][] = [];

      const strongConnect = (v: string) => {
        indices.set(v, nextIndex);
        lowlinks.set(v, nextIndex);
        nextIndex += 1;
        stack.push(v);
        onStack.add(v);

        for (const w of adj.get(v) ?? []) {
          if (!indices.has(w)) {
            strongConnect(w);
            lowlinks.set(v, Math.min(lowlinks.get(v)!, lowlinks.get(w)!));
          } else if (onStack.has(w)) {
            lowlinks.set(v, Math.min(lowlinks.get(v)!, indices.get(w)!));
          }
        }

        if (lowlinks.get(v) === indices.get(v)) {
          const component: string[] = [];
          for (;;) {
            const w = stack.pop()!;
            onStack.delete(w);
            component.push(w);
            if (w === v) break;
          }
          if (component.length >= 2) {
            sccs.push(component);
          }
        }
      };

      for (const node of [...allNodes].sort()) {
        if (!indices.has(node)) strongConnect(node);
      }

      const cycles: Array<{ members: string[]; questions: OrcaTeamMessageRecord[] }> = [];
      for (const component of sccs) {
        if (component.some((sid) => canReachActive.has(sid))) continue;
        const memberSet = new Set(component);
        const cycleQuestions: OrcaTeamMessageRecord[] = [];
        for (const sid of component) {
          for (const edge of edgesBySender.get(sid) ?? []) {
            if (
              (edge.deliveryStatus === 'accepted' || edge.deliveryStatus === 'delivered')
              && memberSet.has(edge.recipientSessionId)
            ) {
              cycleQuestions.push(edge);
            }
          }
        }
        if (cycleQuestions.length === 0) continue;
        cycles.push({
          members: [...component].sort(),
          questions: cycleQuestions.sort((a, b) => a.id.localeCompare(b.id)),
        });
      }
      return cycles;
    };

    const computeActiveReachableNodes = (
      roster: OrcaPeerTeamRoster | null,
      excludingWorkingSessionId?: string,
      deliveredReplyIds?: ReadonlySet<string>,
      deliveredNoticeIds?: ReadonlySet<string>,
    ): Set<string> => buildWaitGraph(roster, excludingWorkingSessionId, deliveredReplyIds, deliveredNoticeIds).canReachActive;

    return {
      activeLinkEpochByPair,
      messagesById,
      canonicalId,
      repliesByQuestionId,
      classifyOutgoingWait,
      reportRevisionAncestors,
      computePendingReportReviews,
      detectIdleMutualWaitCycles,
      computeActiveReachableNodes,
    };
  }

  async function collectDisconnectQueueEvidence(sessionIds: Iterable<string>): Promise<{
    excludeMessageIds: string[];
    confirmedQueuedMessageIds: string[];
  }> {
    const uniqueSessions = [...new Set(sessionIds)].filter((sid) => typeof sid === 'string' && sid.length > 0);
    if (deps.awaitQueuePersistence) {
      for (const sid of uniqueSessions) {
        await deps.awaitQueuePersistence(sid).catch(() => undefined);
      }
    }
    const exclude = new Set<string>([...pendingDeliveryConfirmations.keys(), ...inFlightPeerDispatches]);
    const confirmedQueued = new Set<string>();
    const coordinator = deps.getCoordinator();
    if (coordinator) {
      for (const sid of uniqueSessions) {
        for (const id of coordinator.getInFlightPeerDeliveryClientIds(sid)) {
          exclude.add(id);
        }
        const plain = coordinator.getPlainQueuedPeerDeliveryClientIds(sid);
        if (plain) {
          for (const id of plain) confirmedQueued.add(id);
        }
      }
    }
    for (const id of exclude) confirmedQueued.delete(id);
    return {
      excludeMessageIds: [...exclude],
      confirmedQueuedMessageIds: [...confirmedQueued],
    };
  }

  async function flushPendingDeliveryConfirmations(): Promise<void> {
    if (pendingDeliveryConfirmations.size === 0) return;
    const entries = [...pendingDeliveryConfirmations.values()];
    const confirmedCorrections: Array<{ teamId: string; id: string }> = [];
    for (const entry of entries) {
      try {
        const res = await deps.store.finalizeDelivery({
          id: entry.messageId,
          nextStatus: 'accepted',
          allowFromVoidedOrUncertain: true,
          ...(entry.mergedMessageIds?.length ? { mergedMessageIds: entry.mergedMessageIds } : {}),
          now: entry.confirmedAt,
        });
        if (res.ok && pendingDeliveryConfirmations.get(entry.messageId) === entry) {
          pendingDeliveryConfirmations.delete(entry.messageId);
        }
        if (
          res.ok
          && res.message
          && res.message.channelKind === 'peer'
          && res.message.messageKind === 'correction'
          && Boolean(res.message.correctsMessageId)
          && (res.message.deliveryStatus === 'accepted' || res.message.deliveryStatus === 'delivered')
        ) {
          confirmedCorrections.push({ teamId: res.message.teamId, id: res.message.id });
        }
      } catch {
      }
    }
    if (confirmedCorrections.length > 0 && checkEnabled() && deps.dispatchHostNotice) {
      for (const corr of confirmedCorrections) {
        if (inFlightCorrectionReviewEmits.has(corr.id)) continue;
        inFlightCorrectionReviewEmits.add(corr.id);
        try {
          await emitPendingReviewNoticesForTeam(corr.teamId, { onlyCorrectionId: corr.id }).catch(() => undefined);
        } finally {
          inFlightCorrectionReviewEmits.delete(corr.id);
        }
      }
    }
  }

  async function confirmPeerMessageDelivered(params: {
    sessionId: string;
    item: AgentInputQueuedMessage;
    mode: 'turn' | 'steer' | 'reconcile';
  }): Promise<void> {
    if (!isOrcaPeerDeliveryItem(params.item)) return;
    const messageId = peerMessageIdOf(params.item);
    const mergedMessageIds = params.item.mergedDeliveryClientIds?.length
      ? [...params.item.mergedDeliveryClientIds]
      : undefined;
    pendingDeliveryConfirmations.set(messageId, {
      messageId,
      ...(mergedMessageIds ? { mergedMessageIds } : {}),
      confirmedAt: now(),
    });
    await flushPendingDeliveryConfirmations();
  }

  async function markPeerMessageUncertain(params: {
    sessionId: string;
    item: AgentInputQueuedMessage;
    errorCode?: string;
    errorMessage?: string;
  }): Promise<void> {
    if (!isOrcaPeerDeliveryItem(params.item)) return;
    const messageId = peerMessageIdOf(params.item);
    try {
      await deps.store.finalizeDelivery({
        id: messageId,
        nextStatus: 'uncertain',
        errorCode: params.errorCode ?? 'DELIVERY_UNKNOWN',
        errorMessage: params.errorMessage ?? 'Peer steer outcome unknown',
        now: now(),
      });
    } catch {
    }
  }

  async function reconcileUndispatchedPeerMessage(params: {
    sessionId: string;
    item: AgentInputQueuedMessage;
  }): Promise<void> {
    if (!checkEnabled() || !isOrcaPeerDeliveryItem(params.item)) return;
    const candidateIds = new Set<string>([peerMessageIdOf(params.item)]);
    for (const absorbedId of params.item.mergedDeliveryClientIds ?? []) {
      if (absorbedId) candidateIds.add(absorbedId);
    }
    const voidedMessages: OrcaTeamMessageRecord[] = [];
    for (const id of candidateIds) {
      if (pendingDeliveryConfirmations.has(id) || inFlightPeerDispatches.has(id)) continue;
      try {
        const voided = await deps.store.voidIfLinkStale({ messageId: id, now: now() });
        if (voided) voidedMessages.push(voided);
      } catch {
      }
    }
    if (voidedMessages.length > 0) {
      discardFromCoordinator(params.sessionId, params.item.clientId);
      await emitVoidNoticesOnce(voidedMessages);
    }
  }

  async function emitVoidNoticesOnce(records: OrcaTeamMessageRecord[]): Promise<string[]> {
    if (!deps.notifyVoidedMessages && !deps.dispatchHostNotice) return [];
    const candidates = records.filter(
      (rec) =>
        rec.deliveryStatus === 'voided_disconnected'
        && rec.voidNotifiedAt === null
        && !inFlightVoidNoticeIds.has(rec.id)
        && !pendingDeliveryConfirmations.has(rec.id),
    );
    if (candidates.length === 0) return [];
    const candidateIds = [...new Set(candidates.map((rec) => rec.id))];
    for (const id of candidateIds) inFlightVoidNoticeIds.add(id);
    try {
      const fresh = await deps.store.inspectPeerQueueItems({
        messageIds: candidateIds,
        voidStale: false,
        now: now(),
      });
      const verified = fresh
        .map((entry) => entry.message)
        .filter(
          (rec): rec is OrcaTeamMessageRecord =>
            rec !== null
            && rec.deliveryStatus === 'voided_disconnected'
            && rec.voidNotifiedAt === null
            && !pendingDeliveryConfirmations.has(rec.id),
        );
      if (verified.length === 0) return [];

      const deliveredRecords: OrcaTeamMessageRecord[] = [];
      if (deps.dispatchHostNotice) {
        for (const rec of verified) {
          const reasonCode = rec.errorCode ?? 'LINK_DISCONNECTED';
          const reasonMessage = rec.errorMessage ?? 'Peer link was disconnected';
          const rawContent =
            `Peer message ${rec.id} to ${rec.recipientSessionId} was voided (${reasonCode}): ${reasonMessage}`;
          const agentText =
            `[Orca Host Notice (kind: voided_peer_message, message_id: ${rec.id}, recipient: ${rec.recipientSessionId}, reason: ${reasonCode}` +
            `${rec.assignmentId ? `, assignment_id: ${rec.assignmentId}` : ''})]\n` +
            `${rawContent}`;
          try {
            const res = await deliverHostNoticeOnce({
              targetSessionId: rec.senderSessionId,
              clientId: `orca-peer-void:${rec.id}`,
              rawContent,
              agentText,
              senderLabel: 'Orca Host',
              context: `peer_void_notice/${rec.id}`,
            });
            if (res.ok) {
              deliveredRecords.push(rec);
            }
          } catch {
          }
        }
      } else {
        deliveredRecords.push(...verified);
      }

      if (deliveredRecords.length === 0) return [];

      if (deps.notifyVoidedMessages) {
        await deps.notifyVoidedMessages(
          deliveredRecords.map((rec) => ({
            teamId: rec.teamId,
            messageId: rec.id,
            senderSessionId: rec.senderSessionId,
            recipientSessionId: rec.recipientSessionId,
            reasonCode: rec.errorCode ?? 'LINK_DISCONNECTED',
            reasonMessage: rec.errorMessage ?? 'Peer link was disconnected',
          })),
        );
      }

      const verifiedIds = deliveredRecords.map((rec) => rec.id);
      await deps.store.markVoidNotified({
        messageIds: verifiedIds,
        now: now(),
      });
      return verifiedIds;
    } catch {
      return [];
    } finally {
      for (const id of candidateIds) inFlightVoidNoticeIds.delete(id);
    }
  }

  async function flushPendingVoidNotices(params?: {
    teamId?: string;
    limit?: number;
  }): Promise<{ notifiedMessageIds: string[] }> {
    if (!checkEnabled() || (!deps.notifyVoidedMessages && !deps.dispatchHostNotice)) {
      return { notifiedMessageIds: [] };
    }
    await flushPendingDeliveryConfirmations();
    if (params?.limit !== undefined) {
      const pending = await deps.store.listPendingVoidNotices(params);
      const notifiedMessageIds = await emitVoidNoticesOnce(pending);
      return { notifiedMessageIds };
    }
    const PAGE_SIZE = 200;
    const notifiedMessageIds: string[] = [];
    let afterCursor: { createdAt: number; id: string } | undefined;
    for (;;) {
      const pending = await deps.store.listPendingVoidNotices({
        ...(params?.teamId ? { teamId: params.teamId } : {}),
        limit: PAGE_SIZE,
        ...(afterCursor ? { afterCursor } : {}),
      });
      if (pending.length === 0) break;
      const last = pending[pending.length - 1]!;
      const nextCursor = { createdAt: last.createdAt, id: last.id };
      const batchNotified = await emitVoidNoticesOnce(pending);
      notifiedMessageIds.push(...batchNotified);
      if (pending.length < PAGE_SIZE) break;
      if (
        afterCursor
        && afterCursor.createdAt === nextCursor.createdAt
        && afterCursor.id === nextCursor.id
      ) {
        break;
      }
      afterCursor = nextCursor;
    }
    return { notifiedMessageIds };
  }

  async function emitPendingReviewNoticesForTeam(
    teamId: string,
    opts?: { onlyCorrectionId?: string; onlyReportId?: string },
  ): Promise<{ notifiedKeys: string[]; receipts: OrcaPendingReviewNoticeResult[] }> {
    if (!deps.dispatchHostNotice) return { notifiedKeys: [], receipts: [] };
    const graphData = await deps.store.listTeamPeerGraph({ teamId, mode: 'review' });
    const graph = analyzeTeamPeerGraph(graphData.links, graphData.messages);
    const reviews = graph.computePendingReportReviews();
    const notifiedKeys: string[] = [];
    const receipts: OrcaPendingReviewNoticeResult[] = [];
    const isActualDelivery = (res: HostNoticeDeliveryResult): boolean =>
      res.ok && res.state !== 'skipped_inactive';
    const toReceipt = (
      recipient: OrcaReviewNoticeRecipientRole,
      targetSessionId: string,
      clientId: string,
      res: HostNoticeDeliveryResult,
      updatedAt: number,
    ): OrcaReviewNoticeRecipientReceipt => ({
      recipient,
      targetSessionId,
      clientId,
      state: res.state,
      queuePosition: res.ok ? (res.queuePosition ?? null) : null,
      ...(res.ok && res.held ? { held: true } : {}),
      deduplicated: res.ok ? res.deduplicated : false,
      errorCode: res.ok ? null : res.errorCode,
      updatedAt,
    });
    for (const review of reviews) {
      if (
        opts?.onlyReportId
        && review.report.id !== opts.onlyReportId
        && review.report.requestId !== opts.onlyReportId
      ) {
        continue;
      }
      for (const corr of review.pendingCorrections) {
        if (opts?.onlyCorrectionId && corr.id !== opts.onlyCorrectionId) continue;
        const shadowedByNewerBranchReport = reviews.some(
          (other) =>
            other.report.id !== review.report.id
            && other.report.senderSessionId === review.report.senderSessionId
            && other.pendingCorrections.some((c) => c.id === corr.id)
            && graph.reportRevisionAncestors(other.report).has(review.report.id),
        );
        if (shadowedByNewerBranchReport) continue;
        const reviewKey = `${review.report.id}:${corr.id}`;
        const summary = formatBoundedReviewSummary(corr.body);
        const rawContent =
          `Report ${review.report.requestId} needs review: adopted message ${corr.correctsMessageId ?? ''} ` +
          `was corrected by ${corr.id} (summary: ${summary}).`;
        const leadAgentText =
          `[Orca Host Notice (kind: report_review_needed, report_id: ${review.report.requestId}, ` +
          `report_message_id: ${review.report.id}, correction_id: ${corr.id}, ` +
          `corrects_message_id: ${corr.correctsMessageId ?? ''})]\n` +
          `${rawContent} Use team message detail lookup with ${corr.id} for full text if needed.`;
        const reporterAgentText =
          `[Orca Host Notice (kind: report_review_needed, report_id: ${review.report.requestId}, ` +
          `report_message_id: ${review.report.id}, correction_id: ${corr.id}, ` +
          `corrects_message_id: ${corr.correctsMessageId ?? ''})]\n` +
          `${rawContent} Please review ${corr.id} and submit an updated report correcting ${review.report.id}.`;

        const storedPair = review.report.references?.reviewNotices?.[corr.id];
        const leadClientId = `orca-peer-review:${reviewKey}:lead`;
        const reporterClientId = `orca-peer-review:${reviewKey}:reporter`;

        const deliverAndRecord = async (
          recipient: OrcaReviewNoticeRecipientRole,
          targetSessionId: string,
          clientId: string,
          agentText: string,
          storedReceipt?: OrcaReviewNoticeStoredReceipt,
        ): Promise<{ res: HostNoticeDeliveryResult; receipt: OrcaReviewNoticeRecipientReceipt }> => {
          const res = await deliverHostNoticeOnce({
            targetSessionId,
            targetRole: recipient === 'lead' ? 'lead' : 'worker',
            clientId,
            rawContent,
            agentText,
            senderLabel: 'Orca Host',
            context: `peer_report_review/${reviewKey}/${recipient}`,
            storedReceipt,
          });
          const ts = now();
          await deps.store
            .recordReviewNoticeReceipt({
              teamId,
              reportMessageId: review.report.id,
              correctionId: corr.id,
              recipient,
              clientId,
              targetSessionId,
              state: res.state,
              errorCode: res.ok ? null : res.errorCode,
              now: ts,
            })
            .catch(() => undefined);
          return {
            res,
            receipt: toReceipt(recipient, targetSessionId, clientId, res, ts),
          };
        };

        const [leadOutcome, reporterOutcome] = await Promise.all([
          deliverAndRecord(
            'lead',
            review.report.recipientSessionId,
            leadClientId,
            leadAgentText,
            storedPair?.lead,
          ),
          deliverAndRecord(
            'reporter',
            review.report.senderSessionId,
            reporterClientId,
            reporterAgentText,
            storedPair?.reporter,
          ),
        ]);

        receipts.push({
          reviewKey,
          reportId: review.report.requestId,
          reportMessageId: review.report.id,
          correctionId: corr.id,
          correctsMessageId: corr.correctsMessageId ?? null,
          summary,
          lead: leadOutcome.receipt,
          reporter: reporterOutcome.receipt,
        });

        if (
          leadOutcome.res.ok
          && reporterOutcome.res.ok
          && (isActualDelivery(leadOutcome.res) || isActualDelivery(reporterOutcome.res))
        ) {
          notifiedKeys.push(reviewKey);
        }
      }
    }
    return { notifiedKeys, receipts };
  }

  function discardFromCoordinator(sessionId: string, clientId: string): void {
    const coordinator = deps.getCoordinator();
    if (!coordinator) return;
    if (coordinator.hasPendingQueueItem(sessionId, clientId)) {
      coordinator.remove(sessionId, clientId);
    }
  }

  async function setTeamLinks(params: {
    teamId: string;
    actor: OrcaTeamLinkDecisionSource;
    changes: Array<{
      memberASessionId: string;
      memberBSessionId: string;
      action: 'connect' | 'disconnect';
    }>;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    const roster = await deps.resolveTeamById(params.teamId);
    if (!roster || roster.status !== 'active') {
      return { ok: false as const, errorCode: 'TEAM_NOT_ACTIVE', message: 'Orca team is not active' };
    }
    const workerBySession = new Map(roster.workers.map((w) => [w.sessionId, w]));
    for (const change of params.changes) {
      if (change.memberASessionId === change.memberBSessionId) {
        return { ok: false as const, errorCode: 'INVALID_PAIR', message: 'Cannot link a worker to itself' };
      }
      const wA = workerBySession.get(change.memberASessionId);
      const wB = workerBySession.get(change.memberBSessionId);
      if (!wA || !wB || !isWorkerActiveStatus(wA.status) || !isWorkerActiveStatus(wB.status)) {
        return { ok: false as const, errorCode: 'INVALID_MEMBER', message: 'Both endpoints must be active workers in this team' };
      }
      if (change.action === 'connect') {
        if (wA.isRemote || wB.isRemote) {
          return {
            ok: false as const,
            errorCode: 'CROSS_DEVICE_UNSUPPORTED',
            message: 'Cross-device peer collaboration links are not enabled in this phase',
          };
        }
        if (!wA.supportsPeerCollab || !wB.supportsPeerCollab) {
          return {
            ok: false as const,
            errorCode: 'UNSUPPORTED_CAPABILITY',
            message: 'One or more workers do not support peer collaboration',
          };
        }
      }
    }
    await flushPendingDeliveryConfirmations();
    const disconnectedSessions = new Set<string>();
    for (const change of params.changes) {
      if (change.action === 'disconnect') {
        disconnectedSessions.add(change.memberASessionId);
        disconnectedSessions.add(change.memberBSessionId);
      }
    }
    const disconnectEvidence = disconnectedSessions.size > 0
      ? await collectDisconnectQueueEvidence(disconnectedSessions)
      : { excludeMessageIds: [...pendingDeliveryConfirmations.keys(), ...inFlightPeerDispatches], confirmedQueuedMessageIds: [] };
    const res = await deps.store.setLinksBatch({
      teamId: params.teamId,
      actor: params.actor,
      changes: params.changes,
      ...(disconnectEvidence.excludeMessageIds.length > 0
        ? { excludeMessageIds: disconnectEvidence.excludeMessageIds }
        : {}),
      ...(disconnectEvidence.confirmedQueuedMessageIds.length > 0
        ? { confirmedQueuedMessageIds: disconnectEvidence.confirmedQueuedMessageIds }
        : {}),
      now: now(),
    });
    if (!res.ok) {
      return {
        ok: false as const,
        errorCode: res.errorCode,
        message: res.message,
        ...(res.lockedPair ? { lockedPair: res.lockedPair } : {}),
      };
    }
    const voidedMessages = res.voidedMessages ?? [];
    for (const msg of voidedMessages) {
      discardFromCoordinator(msg.recipientSessionId, msg.id);
    }
    await emitVoidNoticesOnce(voidedMessages);
    return {
      ok: true as const,
      links: res.links ?? [],
      voidedMessages,
    };
  }

  async function listTeamLinks(params: {
    teamId: string;
    memberSessionId?: string;
    activeOnly?: boolean;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled', links: [] as [] };
    }
    const links = await deps.store.listLinks(params);
    return { ok: true as const, links };
  }

  async function sendPeerMessage(params: {
    teamId?: string;
    senderSessionId: string;
    recipientSessionId: string;
    requestId: string;
    messageKind?: OrcaPeerMessageKind;
    expectsReply?: boolean;
    replyToMessageId?: string;
    replyToMessageIds?: string[];
    correctsMessageId?: string;
    assignmentId?: string | null;
    body: string;
    delivery?: OrcaTeamMessageDeliveryMode;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    await flushPendingDeliveryConfirmations();
    const body = params.body.trim();
    if (!body) {
      return { ok: false as const, errorCode: 'EMPTY_MESSAGE', message: 'Peer message body cannot be empty' };
    }
    const [senderCtx, recipientCtx] = await Promise.all([
      deps.resolveTeamContext(params.senderSessionId),
      deps.resolveTeamContext(params.recipientSessionId),
    ]);
    if (
      !senderCtx
      || !recipientCtx
      || senderCtx.role !== 'worker'
      || recipientCtx.role !== 'worker'
      || senderCtx.teamId !== recipientCtx.teamId
      || (params.teamId && senderCtx.teamId !== params.teamId)
    ) {
      return { ok: false as const, errorCode: 'NOT_AUTHORIZED', message: 'Sender and recipient must be active workers in the same team' };
    }
    if (!isWorkerActiveStatus(senderCtx.workerStatus) || !isWorkerActiveStatus(recipientCtx.workerStatus)) {
      return { ok: false as const, errorCode: 'MEMBER_INACTIVE', message: 'Sender or recipient worker is inactive' };
    }
    if (senderCtx.isRemote || recipientCtx.isRemote) {
      return { ok: false as const, errorCode: 'CROSS_DEVICE_UNSUPPORTED', message: 'Cross-device peer messaging is unsupported' };
    }
    if (senderCtx.supportsPeerCollab === false || recipientCtx.supportsPeerCollab === false) {
      return { ok: false as const, errorCode: 'UNSUPPORTED_CAPABILITY', message: 'Peer runtime does not support peer collaboration' };
    }

    const replyToMessageIds = normalizeReplyIds(params.replyToMessageId, params.replyToMessageIds);
    const messageKind: OrcaPeerMessageKind =
      params.messageKind
      ?? (params.correctsMessageId
        ? 'correction'
        : replyToMessageIds.length > 0
          ? 'reply'
          : 'request');
    const expectsReply =
      params.expectsReply
      ?? (messageKind === 'request');
    const delivery: OrcaTeamMessageDeliveryMode = params.delivery ?? 'queue';

    let resolvedAssignmentId: string | null | undefined = params.assignmentId;
    if (
      resolvedAssignmentId === undefined
      && expectsReply
      && messageKind !== 'reply'
      && messageKind !== 'correction'
    ) {
      const coordinator = deps.getCoordinator();
      const activeSnap = coordinator?.getActiveTurnDeliveredInputs(params.senderSessionId) ?? null;
      const attribution = await resolveTurnLeadAssignments({
        sessionId: params.senderSessionId,
        deliveredTurn: activeSnap,
        teamId: senderCtx.teamId,
        maxAttempts: 2,
      });
      if (attribution.lookupFailed && attribution.enteredLeadAssignmentIds.length < 2) {
        return {
          ok: false as const,
          retryable: true as const,
          errorCode: 'ASSIGNMENT_LOOKUP_FAILED',
          message: 'Unable to determine turn assignment attribution due to temporary lookup failure; please retry',
        };
      }
      if (attribution.provenanceComplete && attribution.participatingLeadAssignmentIds.length === 1) {
        resolvedAssignmentId = attribution.participatingLeadAssignmentIds[0]!;
      }
    }

    const reserved = await deps.store.reservePeerMessage({
      teamId: senderCtx.teamId,
      senderSessionId: params.senderSessionId,
      recipientSessionId: params.recipientSessionId,
      requestId: params.requestId,
      messageKind,
      expectsReply,
      ...(replyToMessageIds.length ? { replyToMessageIds } : {}),
      ...(params.correctsMessageId ? { correctsMessageId: params.correctsMessageId } : {}),
      ...(resolvedAssignmentId !== undefined ? { assignmentId: resolvedAssignmentId } : {}),
      body,
      deliveryMode: delivery,
      now: now(),
    });
    if (!reserved.ok) {
      return {
        ok: false as const,
        errorCode: reserved.errorCode,
        message: reserved.message,
        ...(reserved.existingMessage ? { existingMessage: reserved.existingMessage } : {}),
      };
    }
    const reservedMsg = reserved.message!;
    const effectiveMsg = reserved.effectiveMessage ?? reservedMsg;
    const terminalNonSuccessResult = (
      effective: OrcaTeamMessageRecord,
      deduplicated: boolean,
    ) => {
      if (
        effective.deliveryStatus !== 'rejected'
        && effective.deliveryStatus !== 'uncertain'
        && effective.deliveryStatus !== 'voided_disconnected'
        && effective.deliveryStatus !== 'cancelled'
      ) {
        return null;
      }
      const fallbackCode =
        effective.deliveryStatus === 'uncertain'
          ? 'DELIVERY_UNKNOWN'
          : effective.deliveryStatus === 'voided_disconnected'
            ? 'LINK_DISCONNECTED'
            : effective.deliveryStatus === 'cancelled'
              ? 'CANCELLED'
              : 'DELIVERY_REJECTED';
      const fallbackMessage =
        effective.deliveryStatus === 'voided_disconnected'
          ? 'Original peer message was voided after disconnect'
          : effective.deliveryStatus === 'cancelled'
            ? 'Original peer message was cancelled'
            : 'Original peer delivery did not succeed';
      return {
        ok: false as const,
        deduplicated,
        errorCode: effective.errorCode ?? fallbackCode,
        message: effective.errorMessage ?? fallbackMessage,
        record: effective,
        effectiveMessage: effective,
        existingMessage: reservedMsg,
      };
    };
    if (reserved.deduplicated) {
      const nonSuccess = terminalNonSuccessResult(effectiveMsg, true);
      if (nonSuccess) return nonSuccess;
      return {
        ok: true as const,
        deduplicated: true,
        message: reservedMsg,
        effectiveMessage: effectiveMsg,
      };
    }

    inFlightPeerDispatches.add(reservedMsg.id);
    let dispatchResult: Awaited<ReturnType<OrcaPeerCollabHubDeps['dispatchPeerMessage']>>;
    try {
      dispatchResult = await deps.dispatchPeerMessage({
        targetSessionId: params.recipientSessionId,
        senderSessionId: params.senderSessionId,
        senderWorkerId: senderCtx.workerId,
        senderLabel: senderCtx.workerLabel ?? params.senderSessionId,
        messageId: reservedMsg.id,
        linkEpoch: reservedMsg.linkEpoch!,
        messageKind,
        expectsReply,
        ...(replyToMessageIds.length ? { replyToMessageIds } : {}),
        ...(params.correctsMessageId ? { correctsMessageId: params.correctsMessageId } : {}),
        ...(resolvedAssignmentId !== undefined ? { assignmentId: resolvedAssignmentId } : {}),
        body,
        delivery,
      });
    } finally {
      inFlightPeerDispatches.delete(reservedMsg.id);
    }

    if (dispatchResult.ok) {
      const nextStatus =
        dispatchResult.mode === 'steered' || dispatchResult.mode === 'dispatched'
          ? 'accepted'
          : dispatchResult.steerFallbackReason === 'STEER_UNCERTAIN'
            ? 'uncertain'
            : 'queued';
      const confirmedAt = now();
      let pendingConfirmEntry: { messageId: string; confirmedAt: number } | undefined;
      if (nextStatus === 'accepted') {
        pendingConfirmEntry = { messageId: reservedMsg.id, confirmedAt };
        pendingDeliveryConfirmations.set(reservedMsg.id, pendingConfirmEntry);
      }
      let finalMsg = reservedMsg;
      try {
        const finalized = await deps.store.finalizeDelivery({
          id: reservedMsg.id,
          nextStatus,
          ...(nextStatus === 'accepted' ? { allowFromVoidedOrUncertain: true } : {}),
          ...(nextStatus === 'uncertain' ? { errorCode: 'DELIVERY_UNKNOWN', errorMessage: 'Peer steer outcome unknown' } : {}),
          now: confirmedAt,
        });
        if (finalized.ok && finalized.message) {
          finalMsg = finalized.message;
        }
        if (
          pendingConfirmEntry
          && finalized.ok
          && pendingDeliveryConfirmations.get(reservedMsg.id) === pendingConfirmEntry
        ) {
          pendingDeliveryConfirmations.delete(reservedMsg.id);
        }
      } catch (err) {
        if (nextStatus !== 'accepted') throw err;
        finalMsg = { ...reservedMsg, deliveryStatus: 'accepted', updatedAt: confirmedAt };
      }
      if (nextStatus === 'queued' && finalMsg.deliveryStatus === 'queued') {
        const staleVoided = await deps.store.voidIfLinkStale({
          messageId: reservedMsg.id,
          now: now(),
        }).catch(() => null);
        if (staleVoided) {
          discardFromCoordinator(params.recipientSessionId, reservedMsg.id);
          await emitVoidNoticesOnce([staleVoided]);
          return {
            ok: false as const,
            errorCode: staleVoided.errorCode ?? 'LINK_DISCONNECTED',
            message: staleVoided.errorMessage ?? 'Peer link was disconnected',
            record: staleVoided,
            effectiveMessage: staleVoided,
            existingMessage: reservedMsg,
          };
        }
      }
      const nonSuccessFinal = terminalNonSuccessResult(finalMsg, false);
      if (nonSuccessFinal) return nonSuccessFinal;
      if (nextStatus === 'uncertain') {
        return {
          ok: false as const,
          errorCode: 'DELIVERY_UNKNOWN',
          message: 'Peer steer outcome unknown',
          record: finalMsg,
          effectiveMessage: finalMsg,
          existingMessage: reservedMsg,
        };
      }
      if (
        messageKind === 'correction'
        && params.correctsMessageId
        && (finalMsg.deliveryStatus === 'accepted' || finalMsg.deliveryStatus === 'queued')
      ) {
        await emitPendingReviewNoticesForTeam(senderCtx.teamId, { onlyCorrectionId: finalMsg.id }).catch(() => undefined);
      }
      return {
        ok: true as const,
        deduplicated: false,
        message: finalMsg,
        effectiveMessage: finalMsg,
        dispatchMode: dispatchResult.mode,
        ...(dispatchResult.steerFallbackReason ? { steerFallbackReason: dispatchResult.steerFallbackReason } : {}),
      };
    }

    const outcomeCode =
      'code' in dispatchResult.dispatchOutcome
        ? dispatchResult.dispatchOutcome.code
        : dispatchResult.dispatchOutcome.reason;
    const isUncertain =
      dispatchResult.steerFallbackReason === 'STEER_UNCERTAIN'
      || outcomeCode === 'DELIVERY_UNKNOWN';
    const finalized = await deps.store.finalizeDelivery({
      id: reservedMsg.id,
      nextStatus: isUncertain ? 'uncertain' : 'rejected',
      errorCode: outcomeCode,
      errorMessage: dispatchResult.dispatchOutcome.message,
      now: now(),
    });
    const finalMsg = finalized.ok && finalized.message ? finalized.message : reservedMsg;
    return {
      ok: false as const,
      errorCode: isUncertain ? 'DELIVERY_UNKNOWN' : outcomeCode,
      message: dispatchResult.dispatchOutcome.message,
      record: finalMsg,
    };
  }

  async function recordLeadReportAdoption(params: {
    teamId: string;
    reporterSessionId: string;
    leadSessionId: string;
    reportId: string;
    adoptedMessageIds: string[];
    correctsMessageId?: string;
    summary?: string;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    const res = await deps.store.recordLeadReportAdoption({
      teamId: params.teamId,
      reporterSessionId: params.reporterSessionId,
      leadSessionId: params.leadSessionId,
      reportId: params.reportId,
      adoptedMessageIds: params.adoptedMessageIds,
      ...(params.correctsMessageId ? { correctsMessageId: params.correctsMessageId } : {}),
      ...(params.summary !== undefined ? { summary: params.summary } : {}),
      now: now(),
    });
    if (!res.ok) {
      return {
        ok: false as const,
        errorCode: res.errorCode,
        message: res.message,
        ...(res.existingMessage ? { existingMessage: res.existingMessage } : {}),
      };
    }
    if (!res.deduplicated && res.message) {
      await emitPendingReviewNoticesForTeam(params.teamId, { onlyReportId: res.message.id }).catch(() => undefined);
    }
    return {
      ok: true as const,
      deduplicated: Boolean(res.deduplicated),
      message: res.message!,
    };
  }

  async function getLeadReportAdoption(params: { teamId: string; reportId: string }) {
    if (!checkEnabled()) {
      return {
        ok: false,
        errorCode: 'PEER_COLLAB_DISABLED',
        report: null,
        adoptedMessages: [],
        correctionsByAdoptedId: {},
      };
    }
    const res = await deps.store.getLeadReportByReportId(params);
    return { ok: true, ...res };
  }

  async function getPeerQueueStatus(params: { callerSessionId: string; targetSessionId: string }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    const [callerCtx, targetCtx] = await Promise.all([
      deps.resolveTeamContext(params.callerSessionId),
      deps.resolveTeamContext(params.targetSessionId),
    ]);
    if (!callerCtx || !targetCtx || callerCtx.teamId !== targetCtx.teamId || targetCtx.role !== 'worker') {
      return { ok: false as const, errorCode: 'NOT_AUTHORIZED', message: 'Caller cannot inspect target worker queue status' };
    }
    if (callerCtx.role === 'worker' && params.callerSessionId !== params.targetSessionId) {
      const link = await deps.store.getLink({
        teamId: callerCtx.teamId,
        memberASessionId: params.callerSessionId,
        memberBSessionId: params.targetSessionId,
      });
      if (!link || link.status !== 'active') {
        return { ok: false as const, errorCode: 'LINK_NOT_ACTIVE', message: 'Active peer link required to inspect queue status' };
      }
    }

    const coordinator = deps.getCoordinator();
    if (!coordinator) {
      return { ok: false as const, errorCode: 'HOST_NOT_READY', message: 'Input coordinator is unavailable' };
    }
    await flushPendingDeliveryConfirmations();
    await coordinator.ensureQueueRestored(params.targetSessionId).catch(() => undefined);
    const snapshot = coordinator.getQueueControlSnapshot(params.targetSessionId);
    const inspection = coordinator.getQueueInspection(params.targetSessionId);
    const consumingIds = new Set(inspection.filter((e) => e.consuming).map((e) => e.queuedMessageId));
    const peerItems = snapshot.pendingQueue.filter(isOrcaPeerDeliveryItem);
    const regularPeerIds = peerItems.filter((item) => !isUncertainPeerSteerItem(item)).map(peerMessageIdOf);
    const uncertainPeerIds = peerItems.filter(isUncertainPeerSteerItem).map(peerMessageIdOf);

    const inspectedMap = new Map<
      string,
      { state: 'actionable' | 'voided' | 'settled' | 'uncertain' | 'missing'; message: OrcaTeamMessageRecord | null }
    >();
    if (regularPeerIds.length > 0 || uncertainPeerIds.length > 0) {
      try {
        const voidedToNotify: OrcaTeamMessageRecord[] = [];
        if (regularPeerIds.length > 0) {
          const inspected = await deps.store.inspectPeerQueueItems({
            messageIds: regularPeerIds,
            voidStale: true,
            now: now(),
          });
          for (const entry of inspected) {
            inspectedMap.set(entry.id, { state: entry.state, message: entry.message });
            if (entry.state === 'voided') {
              discardFromCoordinator(params.targetSessionId, entry.id);
              if (entry.message) voidedToNotify.push(entry.message);
            }
          }
        }
        if (uncertainPeerIds.length > 0) {
          const uncertainInspected = await deps.store.inspectPeerQueueItems({
            messageIds: uncertainPeerIds,
            voidStale: false,
            now: now(),
          });
          for (const entry of uncertainInspected) {
            inspectedMap.set(entry.id, {
              state: entry.state === 'missing' ? 'uncertain' : entry.state === 'voided' ? 'uncertain' : entry.state,
              message: entry.message,
            });
          }
        }
        await emitVoidNoticesOnce(voidedToNotify);
      } catch {
        return {
          ok: false as const,
          errorCode: 'STORAGE_UNAVAILABLE',
          message: 'Peer message storage temporarily unavailable; queued items preserved',
        };
      }
    }

    let totalQueuedCount = 0;
    let ownQueuedCount = 0;
    const ownMessages: OrcaPeerOwnQueuedMessageView[] = [];
    for (const item of snapshot.pendingQueue) {
      const isPeer = isOrcaPeerDeliveryItem(item);
      const msgId = peerMessageIdOf(item);
      const inspected = isPeer ? inspectedMap.get(msgId) : undefined;
      if (isPeer && inspected && inspected.state !== 'actionable' && inspected.state !== 'uncertain') {
        continue;
      }
      totalQueuedCount += 1;
      const isOwn = isPeer && item.origin?.kind === 'orca' && item.origin.senderSessionId === params.callerSessionId;
      if (isOwn) {
        ownQueuedCount += 1;
        const consuming = consumingIds.has(item.clientId);
        const uncertain = isUncertainPeerSteerItem(item);
        const record = inspected?.message;
        const isSpecial =
          item.orcaPeerDelivery?.messageKind === 'reply'
          || item.orcaPeerDelivery?.messageKind === 'correction'
          || Boolean(item.orcaPeerDelivery?.replyToMessageId)
          || Boolean(item.orcaPeerDelivery?.replyToMessageIds?.length)
          || Boolean(item.orcaPeerDelivery?.correctsMessageId)
          || Boolean(item.orcaPeerDelivery?.assignmentId);
        ownMessages.push({
          messageId: msgId,
          requestId: record?.requestId ?? '',
          position: totalQueuedCount,
          status: record?.deliveryStatus ?? (uncertain ? 'uncertain' : 'queued'),
          revision: record?.revision ?? item.orcaPeerDelivery?.teamMessageRevision ?? 1,
          body: record?.body ?? peerRawBodyOf(item),
          editable: !consuming && !uncertain && !item.held,
          cancellable: !consuming && !uncertain && !item.held,
          mergeable: !consuming && !uncertain && !item.held && !isSpecial,
          consuming,
          uncertain,
        });
      }
    }

    return {
      ok: true as const,
      targetSessionId: params.targetSessionId,
      totalQueuedCount,
      ownQueuedCount,
      otherQueuedCount: totalQueuedCount - ownQueuedCount,
      ownMessages,
    };
  }

  async function editPeerQueuedMessage(params: {
    callerSessionId: string;
    targetSessionId: string;
    messageId: string;
    body: string;
    expectedRevision?: number;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    await flushPendingDeliveryConfirmations();
    const callerCtx = await deps.resolveTeamContext(params.callerSessionId);
    const targetCtx = await deps.resolveTeamContext(params.targetSessionId);
    if (!callerCtx || !targetCtx || callerCtx.teamId !== targetCtx.teamId) {
      return { ok: false as const, errorCode: 'NOT_AUTHORIZED', message: 'Caller is not in target team' };
    }
    const coordinator = deps.getCoordinator();
    if (!coordinator) {
      return { ok: false as const, errorCode: 'HOST_NOT_READY', message: 'Input coordinator is unavailable' };
    }
    await coordinator.ensureQueueRestored(params.targetSessionId).catch(() => undefined);
    const editLockId = `peer_edit_${randomUUID().replace(/-/g, '')}`;
    try {
      coordinator.setEditLock(params.targetSessionId, params.messageId, true, { editLockId });
    } catch {
      const existing = await deps.store.getMessageById({
        teamId: callerCtx.teamId,
        messageId: params.messageId,
        callerSessionId: params.callerSessionId,
        callerRole: callerCtx.role,
      });
      const rec = existing.ok ? (existing.message ?? undefined) : undefined;
      const code =
        rec?.deliveryStatus === 'accepted' || rec?.deliveryStatus === 'delivered'
          ? 'ALREADY_DELIVERED'
          : rec?.deliveryStatus === 'uncertain'
            ? 'UNCERTAIN_LOCKED'
            : 'NOT_QUEUED';
      return { ok: false as const, errorCode: code, message: 'Queued peer message is no longer editable', ...(rec ? { record: rec } : {}) };
    }
    try {
      const res = await deps.store.editMessage({
        teamId: callerCtx.teamId,
        messageId: params.messageId,
        callerSessionId: params.callerSessionId,
        body: params.body,
        ...(params.expectedRevision !== undefined ? { expectedRevision: params.expectedRevision } : {}),
        now: now(),
      });
      if (!res.ok) {
        return {
          ok: false as const,
          errorCode: res.errorCode,
          message: res.message,
          ...(res.record ? { record: res.record } : {}),
        };
      }
      const updated = res.message!;
      coordinator.updatePeerQueuedMessageText(params.targetSessionId, params.messageId, updated.body, updated.revision);
      await coordinator.awaitLatestSnapshotPersistence(params.targetSessionId);
      await deps.awaitQueuePersistence?.(params.targetSessionId);
      return { ok: true as const, message: updated };
    } finally {
      try {
        coordinator.setEditLock(params.targetSessionId, params.messageId, false, { editLockId });
      } catch {}
    }
  }

  async function cancelPeerQueuedMessage(params: {
    callerSessionId: string;
    targetSessionId: string;
    messageId: string;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    await flushPendingDeliveryConfirmations();
    const callerCtx = await deps.resolveTeamContext(params.callerSessionId);
    const targetCtx = await deps.resolveTeamContext(params.targetSessionId);
    if (!callerCtx || !targetCtx || callerCtx.teamId !== targetCtx.teamId) {
      return { ok: false as const, errorCode: 'NOT_AUTHORIZED', message: 'Caller is not in target team' };
    }
    const coordinator = deps.getCoordinator();
    if (!coordinator) {
      return { ok: false as const, errorCode: 'HOST_NOT_READY', message: 'Input coordinator is unavailable' };
    }
    await coordinator.ensureQueueRestored(params.targetSessionId).catch(() => undefined);
    const editLockId = `peer_cancel_${randomUUID().replace(/-/g, '')}`;
    try {
      coordinator.setEditLock(params.targetSessionId, params.messageId, true, { editLockId });
    } catch {
      const existing = await deps.store.getMessageById({
        teamId: callerCtx.teamId,
        messageId: params.messageId,
        callerSessionId: params.callerSessionId,
        callerRole: callerCtx.role,
      });
      const rec = existing.ok ? (existing.message ?? undefined) : undefined;
      const code =
        rec?.deliveryStatus === 'accepted' || rec?.deliveryStatus === 'delivered'
          ? 'ALREADY_DELIVERED'
          : rec?.deliveryStatus === 'uncertain'
            ? 'UNCERTAIN_LOCKED'
            : 'NOT_QUEUED';
      return { ok: false as const, errorCode: code, message: 'Queued peer message is no longer cancellable', ...(rec ? { record: rec } : {}) };
    }
    try {
      const res = await deps.store.cancelMessage({
        teamId: callerCtx.teamId,
        messageId: params.messageId,
        callerSessionId: params.callerSessionId,
        now: now(),
      });
      if (!res.ok) {
        return {
          ok: false as const,
          errorCode: res.errorCode,
          message: res.message,
          ...(res.record ? { record: res.record } : {}),
        };
      }
      coordinator.remove(params.targetSessionId, params.messageId);
      await coordinator.awaitLatestSnapshotPersistence(params.targetSessionId);
      await deps.awaitQueuePersistence?.(params.targetSessionId);
      return { ok: true as const, message: res.message! };
    } finally {
      try {
        coordinator.setEditLock(params.targetSessionId, params.messageId, false, { editLockId });
      } catch {}
    }
  }

  async function mergePeerQueuedMessages(params: {
    callerSessionId: string;
    targetSessionId: string;
    messageIds: string[];
    mergedBody: string;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    await flushPendingDeliveryConfirmations();
    const callerCtx = await deps.resolveTeamContext(params.callerSessionId);
    const targetCtx = await deps.resolveTeamContext(params.targetSessionId);
    if (!callerCtx || !targetCtx || callerCtx.teamId !== targetCtx.teamId) {
      return { ok: false as const, errorCode: 'NOT_AUTHORIZED', message: 'Caller is not in target team' };
    }
    const link = await deps.store.getLink({
      teamId: callerCtx.teamId,
      memberASessionId: params.callerSessionId,
      memberBSessionId: params.targetSessionId,
    });
    if (!link || link.status !== 'active') {
      return { ok: false as const, errorCode: 'LINK_DISCONNECTED', message: 'Peer link is not active' };
    }
    const coordinator = deps.getCoordinator();
    if (!coordinator) {
      return { ok: false as const, errorCode: 'HOST_NOT_READY', message: 'Input coordinator is unavailable' };
    }
    await coordinator.ensureQueueRestored(params.targetSessionId).catch(() => undefined);
    const lockId = `peer_merge_${randomUUID().replace(/-/g, '')}`;
    const merged = coordinator.mergePeerQueuedMessages(params.targetSessionId, {
      callerSessionId: params.callerSessionId,
      clientIds: params.messageIds,
      message: params.mergedBody,
      expectedLinkEpoch: link.linkEpoch,
      lockSurvivorEditLockId: lockId,
    });
    if (!merged.ok) {
      return { ok: false as const, errorCode: merged.reason, message: `Peer merge rejected: ${merged.reason}` };
    }
    try {
      await coordinator.awaitLatestSnapshotPersistence(params.targetSessionId);
      await deps.awaitQueuePersistence?.(params.targetSessionId);
    } catch {
      merged.rollback?.();
      return {
        ok: false as const,
        errorCode: 'SNAPSHOT_PERSIST_FAILED',
        message: 'Failed to persist merged queue snapshot; original queued messages preserved',
      };
    }

    let dbMerged: Awaited<ReturnType<OrcaPeerCollabStore['mergeMessages']>>;
    try {
      dbMerged = await deps.store.mergeMessages({
        teamId: callerCtx.teamId,
        survivorMessageId: merged.survivorClientId,
        absorbedMessageIds: merged.mergedClientIds,
        callerSessionId: params.callerSessionId,
        mergedBody: params.mergedBody,
        now: now(),
      });
    } catch {
      try {
        coordinator.setEditLock(params.targetSessionId, merged.survivorClientId, false, { editLockId: lockId });
      } catch {}
      return {
        ok: false as const,
        errorCode: 'MERGE_PERSIST_FAILED',
        message: 'Failed to record merge destination in message center',
      };
    }
    if (!dbMerged.ok) {
      try {
        coordinator.setEditLock(params.targetSessionId, merged.survivorClientId, false, { editLockId: lockId });
      } catch {}
      return {
        ok: false as const,
        errorCode: dbMerged.errorCode,
        message: dbMerged.message,
      };
    }
    coordinator.updatePeerQueuedMessageText(
      params.targetSessionId,
      dbMerged.survivor!.id,
      dbMerged.survivor!.body,
      dbMerged.survivor!.revision,
    );
    await deps.awaitQueuePersistence?.(params.targetSessionId).catch(() => undefined);
    try {
      coordinator.setEditLock(params.targetSessionId, merged.survivorClientId, false, { editLockId: lockId });
    } catch {}
    return {
      ok: true as const,
      survivor: dbMerged.survivor!,
      absorbed: dbMerged.absorbed ?? [],
    };
  }

  async function verifyRestoredPeerQueueItems(
    _sessionId: string,
    items: readonly AgentInputQueuedMessage[],
  ) {
    const verdicts = new Map<
      string,
      { action: 'allow'; updatedText?: string } | { action: 'discard'; reason: string } | { action: 'keep' }
    >();
    const peerItems = items.filter(isOrcaPeerDeliveryItem);
    if (peerItems.length === 0) return verdicts;
    if (!checkEnabled()) {
      for (const item of peerItems) {
        if (isUncertainPeerSteerItem(item)) {
          verdicts.set(item.clientId, { action: 'keep' });
        } else {
          verdicts.set(item.clientId, { action: 'discard', reason: 'PEER_COLLAB_DISABLED' });
        }
      }
      return verdicts;
    }

    const regularItems: AgentInputQueuedMessage[] = [];
    for (const item of peerItems) {
      if (isUncertainPeerSteerItem(item)) {
        verdicts.set(item.clientId, { action: 'keep' });
      } else {
        regularItems.push(item);
      }
    }
    if (regularItems.length === 0) return verdicts;

    try {
      await flushPendingDeliveryConfirmations();
      for (const item of regularItems) {
        if (item.mergedDeliveryClientIds?.length && item.origin?.kind === 'orca' && item.origin.senderSessionId) {
          const senderCtx = await deps.resolveTeamContext(item.origin.senderSessionId);
          if (senderCtx) {
            await deps.store.mergeMessages({
              teamId: senderCtx.teamId,
              survivorMessageId: peerMessageIdOf(item),
              absorbedMessageIds: [...item.mergedDeliveryClientIds],
              callerSessionId: item.origin.senderSessionId,
              mergedBody: peerRawBodyOf(item),
              allowAlreadyMerged: true,
              now: now(),
            });
          }
        }
      }
      const inspected = await deps.store.inspectPeerQueueItems({
        messageIds: regularItems.map(peerMessageIdOf),
        voidStale: true,
        now: now(),
      });
      const byId = new Map(inspected.map((entry) => [entry.id, entry]));
      const voidedToNotify: OrcaTeamMessageRecord[] = [];
      for (const item of regularItems) {
        const entry = byId.get(peerMessageIdOf(item));
        if (!entry) {
          verdicts.set(item.clientId, { action: 'discard', reason: 'NOT_FOUND' });
          continue;
        }
        if (entry.state === 'actionable') {
          verdicts.set(item.clientId, {
            action: 'allow',
            ...(entry.message ? { updatedText: entry.message.body } : {}),
          });
        } else if (entry.state === 'uncertain') {
          verdicts.set(item.clientId, { action: 'keep' });
        } else if (entry.state === 'voided') {
          if (entry.message) voidedToNotify.push(entry.message);
          verdicts.set(item.clientId, { action: 'discard', reason: 'LINK_DISCONNECTED' });
        } else {
          verdicts.set(item.clientId, { action: 'discard', reason: 'ALREADY_SETTLED' });
        }
      }
      await emitVoidNoticesOnce(voidedToNotify);
      return verdicts;
    } catch {
      for (const item of regularItems) {
        verdicts.set(item.clientId, { action: 'keep' });
      }
      return verdicts;
    }
  }

  async function validatePeerDequeue(
    _sessionId: string,
    item: AgentInputQueuedMessage,
    _mode: 'turn' | 'steer',
  ): Promise<{ action: 'allow'; updatedText?: string } | { action: 'discard'; reason: string } | { action: 'defer'; reason: string }> {
    if (!isOrcaPeerDeliveryItem(item)) return { action: 'allow' };
    if (!checkEnabled()) {
      return { action: 'discard', reason: 'PEER_COLLAB_DISABLED' };
    }
    const messageId = peerMessageIdOf(item);
    try {
      await flushPendingDeliveryConfirmations();
      const hasMerged = Boolean(item.mergedDeliveryClientIds?.length);
      const res = await deps.store.claimForDequeue({
        messageId,
        ...(hasMerged ? { mergedMessageIds: [...item.mergedDeliveryClientIds!], mergedBody: peerRawBodyOf(item) } : {}),
        ...(item.orcaPeerDelivery?.linkEpoch !== undefined ? { expectedLinkEpoch: item.orcaPeerDelivery.linkEpoch } : {}),
        markAccepted: false,
        now: now(),
      });
      if (res.ok) {
        return {
          action: 'allow',
          ...(res.message ? { updatedText: res.message.body } : {}),
        };
      }
      if (res.record && res.record.deliveryStatus === 'voided_disconnected') {
        await emitVoidNoticesOnce([res.record]).catch(() => undefined);
      }
      return { action: 'discard', reason: res.errorCode };
    } catch {
      return { action: 'defer', reason: 'STORAGE_UNAVAILABLE' };
    }
  }

  async function handleWorkerArchivedOrRemoved(params: {
    teamId?: string;
    workerSessionId: string;
    reasonCode?: string;
    reasonMessage?: string;
  }) {
    if (!checkEnabled()) return { voidedMessages: [] };
    await flushPendingDeliveryConfirmations();
    const teamId = params.teamId ?? (await deps.resolveTeamContext(params.workerSessionId))?.teamId;
    if (!teamId) return { voidedMessages: [] };
    const roster = await deps.resolveTeamById(teamId).catch(() => null);
    const affectedSessions = new Set<string>([params.workerSessionId]);
    if (roster) {
      for (const worker of roster.workers) affectedSessions.add(worker.sessionId);
    }
    const evidence = await collectDisconnectQueueEvidence(affectedSessions);
    const voidedMessages = await deps.store.voidPendingForMember({
      teamId,
      memberSessionId: params.workerSessionId,
      reasonCode: params.reasonCode ?? 'MEMBER_ARCHIVED',
      reasonMessage: params.reasonMessage ?? 'Peer worker was archived or removed',
      ...(evidence.excludeMessageIds.length > 0 ? { excludeMessageIds: evidence.excludeMessageIds } : {}),
      ...(evidence.confirmedQueuedMessageIds.length > 0
        ? { confirmedQueuedMessageIds: evidence.confirmedQueuedMessageIds }
        : {}),
      now: now(),
    });
    for (const msg of voidedMessages) {
      discardFromCoordinator(msg.recipientSessionId, msg.id);
    }
    await emitVoidNoticesOnce(voidedMessages);
    if (deps.dispatchHostNotice) {
      const graphData = await deps.store.listTeamPeerGraph({ teamId, mode: 'wait' }).catch(() => null);
      if (graphData) {
        const graph = analyzeTeamPeerGraph(
          graphData.links,
          graphData.messages,
          graphData.closedByNoticeQuestionIds,
        );
        for (const msg of graphData.messages) {
          if (
            msg.channelKind !== 'peer'
            || !msg.expectsReply
            || msg.recipientSessionId !== params.workerSessionId
            || (msg.deliveryStatus !== 'accepted' && msg.deliveryStatus !== 'delivered')
          ) {
            continue;
          }
          if (graph.classifyOutgoingWait(msg) !== 'awaiting_reply') continue;
          const rawContent =
            `Peer worker ${params.workerSessionId} was archived before replying to ${msg.id}.`;
          const agentText =
            `[Orca Host Notice (kind: peer_archived_unanswered, message_id: ${msg.id}, recipient: ${params.workerSessionId}` +
            `${msg.assignmentId ? `, assignment_id: ${msg.assignmentId}` : ''})]\n${rawContent}`;
          await deliverHostNoticeOnce({
            targetSessionId: msg.senderSessionId,
            clientId: `orca-peer-archived:${msg.id}`,
            rawContent,
            agentText,
            senderLabel: 'Orca Host',
            context: `peer_archived_unanswered/${msg.id}`,
          }).catch(() => undefined);
        }
      }
    }
    return { voidedMessages };
  }

  async function listPendingReportReviews(params: {
    teamId: string;
    reportId?: string;
  }): Promise<{ ok: boolean; errorCode?: string; reviews: OrcaPeerPendingReportReview[] }> {
    if (!checkEnabled()) {
      return { ok: false, errorCode: 'PEER_COLLAB_DISABLED', reviews: [] };
    }
    await flushPendingDeliveryConfirmations();
    const graphData = await deps.store.listTeamPeerGraph({ teamId: params.teamId, mode: 'review' });
    const graph = analyzeTeamPeerGraph(graphData.links, graphData.messages);
    const rawReviews = graph.computePendingReportReviews(params.reportId);
    const enrichedReviews = await Promise.all(
      rawReviews.map(async (review) => {
        const receiptsByCorrectionId: Record<
          string,
          { lead: OrcaReviewNoticeRecipientReceipt; reporter: OrcaReviewNoticeRecipientReceipt }
        > = {};
        await Promise.all(
          review.pendingCorrections.map(async (corr) => {
            const reviewKey = `${review.report.id}:${corr.id}`;
            const storedPair = review.report.references?.reviewNotices?.[corr.id];
            const [lead, reporter] = await Promise.all([
              inspectReviewNoticeRecipientReceipt({
                recipient: 'lead',
                targetSessionId: review.report.recipientSessionId,
                clientId: `orca-peer-review:${reviewKey}:lead`,
                stored: storedPair?.lead,
              }),
              inspectReviewNoticeRecipientReceipt({
                recipient: 'reporter',
                targetSessionId: review.report.senderSessionId,
                clientId: `orca-peer-review:${reviewKey}:reporter`,
                stored: storedPair?.reporter,
              }),
            ]);
            receiptsByCorrectionId[corr.id] = { lead, reporter };
          }),
        );
        return {
          ...review,
          receiptsByCorrectionId,
        };
      }),
    );
    return {
      ok: true,
      reviews: enrichedReviews,
    };
  }

  async function flushPendingReviewNotices(params?: {
    teamId?: string;
  }): Promise<{ notifiedReviewKeys: string[]; receipts: OrcaPendingReviewNoticeResult[] }> {
    if (!checkEnabled() || !deps.dispatchHostNotice) {
      return { notifiedReviewKeys: [], receipts: [] };
    }
    await flushPendingDeliveryConfirmations();
    const teamIds = params?.teamId
      ? [params.teamId]
      : await deps.store.listActivePeerCollabTeams();
    const notifiedReviewKeys: string[] = [];
    const receipts: OrcaPendingReviewNoticeResult[] = [];
    for (const teamId of teamIds) {
      const outcome = await emitPendingReviewNoticesForTeam(teamId).catch(() => ({
        notifiedKeys: [] as string[],
        receipts: [] as OrcaPendingReviewNoticeResult[],
      }));
      notifiedReviewKeys.push(...outcome.notifiedKeys);
      receipts.push(...outcome.receipts);
    }
    return { notifiedReviewKeys, receipts };
  }

  async function emitMutualWaitNotices(
    roster: OrcaPeerTeamRoster,
    cycles: Array<{ members: string[]; questions: OrcaTeamMessageRecord[] }>,
  ): Promise<string[]> {
    if (!deps.dispatchHostNotice || cycles.length === 0) return [];
    const notifiedKeys: string[] = [];
    for (const cycle of cycles) {
      const qIds = cycle.questions.map((q) => q.id).sort();
      const cycleKey = qIds.join(',');
      const rawContent =
        `Mutual wait detected with no runnable follow-up between ${cycle.members.join(' <-> ')} on messages [${cycleKey}].`;
      const leadAgentText =
        `[Orca Host Notice (kind: peer_mutual_wait, message_ids: ${cycleKey}, members: ${cycle.members.join(',')})]\n${rawContent}`;
      const leadRes = await deliverHostNoticeOnce({
        targetSessionId: roster.leadSessionId,
        clientId: `orca-peer-mutual:${cycleKey}:lead`,
        rawContent,
        agentText: leadAgentText,
        senderLabel: 'Orca Host',
        context: `peer_mutual_wait/${cycleKey}/lead`,
      });
      let anyDelivered = leadRes.ok;
      for (const memberSid of cycle.members) {
        const memberAgentText =
          `[Orca Host Notice (kind: peer_mutual_wait, message_ids: ${cycleKey}, members: ${cycle.members.join(',')})]\n` +
          `${rawContent} Decide how to proceed or escalate to Lead.`;
        const memberRes = await deliverHostNoticeOnce({
          targetSessionId: memberSid,
          clientId: `orca-peer-mutual:${cycleKey}:${memberSid}`,
          rawContent,
          agentText: memberAgentText,
          senderLabel: 'Orca Host',
          context: `peer_mutual_wait/${cycleKey}/${memberSid}`,
        });
        if (memberRes.ok) anyDelivered = true;
      }
      if (anyDelivered) notifiedKeys.push(cycleKey);
    }
    return notifiedKeys;
  }

  async function resolveTurnLeadAssignments(params: {
    sessionId: string;
    deliveredTurn: ActiveTurnDeliveredSnapshot | null;
    teamId?: string;
    maxAttempts?: number;
  }): Promise<{
    provenanceComplete: boolean;
    lookupFailed: boolean;
    enteredLeadAssignmentIds: string[];
    resumedLeadAssignmentIds: string[];
    participatingLeadAssignmentIds: string[];
  }> {
    const snap = params.deliveredTurn;
    if (!snap || snap.inputs.length === 0) {
      return {
        provenanceComplete: Boolean(snap?.provenanceComplete),
        lookupFailed: false,
        enteredLeadAssignmentIds: [],
        resumedLeadAssignmentIds: [],
        participatingLeadAssignmentIds: [],
      };
    }
    const lookupIds: string[] = [];
    for (const entry of snap.inputs) {
      if (entry.sourceKind === 'orca-lead') continue;
      if (entry.sourceKind === 'orca-peer') {
        const msgId = entry.orcaPeer?.teamMessageId ?? entry.clientId;
        if (msgId) lookupIds.push(msgId);
        for (const alias of entry.mergedClientIds ?? []) {
          if (alias) lookupIds.push(alias);
        }
        for (const targetId of entry.orcaPeer?.replyToMessageIds ?? []) {
          if (targetId) lookupIds.push(targetId);
        }
        if (entry.orcaPeer?.replyToMessageId) {
          lookupIds.push(entry.orcaPeer.replyToMessageId);
        }
      } else {
        const noticeIds = parseNoticeQuestionIds(entry.clientId, ALL_WAIT_NOTICE_PREFIXES);
        if (noticeIds.length > 0) lookupIds.push(...noticeIds);
      }
    }

    const resumedLeadSet = new Set<string>();
    let lookupFailed = false;
    if (lookupIds.length > 0) {
      const maxAttempts = Math.max(1, params.maxAttempts ?? 1);
      let lookedUp: OrcaTeamMessageRecord[] | null = null;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        try {
          const teamId = params.teamId ?? (await deps.resolveTeamContext(params.sessionId))?.teamId;
          if (!teamId) {
            lookupFailed = true;
            lookedUp = null;
            continue;
          }
          lookedUp = await deps.store.getMessagesByIds({ teamId, messageIds: lookupIds });
          lookupFailed = false;
          break;
        } catch {
          lookupFailed = true;
          lookedUp = null;
        }
      }
      if (!lookupFailed && lookedUp) {
        const byId = new Map(lookedUp.map((m) => [m.id, m]));
        const resolveCanon = (id: string): string => {
          let cur = id;
          const seen = new Set<string>();
          while (cur && !seen.has(cur)) {
            seen.add(cur);
            const rec = byId.get(cur);
            if (!rec?.mergedIntoMessageId) break;
            cur = rec.mergedIntoMessageId;
          }
          return cur;
        };
        for (const entry of snap.inputs) {
          if (entry.sourceKind === 'orca-lead') continue;
          if (entry.sourceKind === 'orca-peer') {
            const entryMsgIds = [
              entry.orcaPeer?.teamMessageId ?? entry.clientId,
              ...(entry.mergedClientIds ?? []),
            ].filter(Boolean);
            const replyTargets: string[] = [
              ...(entry.orcaPeer?.replyToMessageIds ?? []),
              ...(entry.orcaPeer?.replyToMessageId ? [entry.orcaPeer.replyToMessageId] : []),
            ];
            for (const rawEntryId of entryMsgIds) {
              const rec = byId.get(resolveCanon(rawEntryId)) ?? byId.get(rawEntryId);
              if (rec?.replyToMessageIds?.length) {
                replyTargets.push(...rec.replyToMessageIds);
              }
            }
            for (const rawTarget of replyTargets) {
              const q = byId.get(resolveCanon(rawTarget)) ?? byId.get(rawTarget);
              if (q && q.senderSessionId === params.sessionId && q.assignmentId) {
                resumedLeadSet.add(q.assignmentId);
              }
            }
          } else {
            const noticeIds = parseNoticeQuestionIds(entry.clientId, ALL_WAIT_NOTICE_PREFIXES);
            for (const rawTarget of noticeIds) {
              const q = byId.get(resolveCanon(rawTarget)) ?? byId.get(rawTarget);
              if (q && q.senderSessionId === params.sessionId && q.assignmentId) {
                resumedLeadSet.add(q.assignmentId);
              }
            }
          }
        }
      }
    }
    const enteredLeadAssignmentIds = resolveEnteredLeadAssignmentIds(snap.inputs, resumedLeadSet);
    const resumedLeadAssignmentIds = [...resumedLeadSet];
    const participatingLeadAssignmentIds = [
      ...new Set([...enteredLeadAssignmentIds, ...resumedLeadAssignmentIds]),
    ];
    return {
      provenanceComplete: snap.provenanceComplete && !lookupFailed,
      lookupFailed,
      enteredLeadAssignmentIds,
      resumedLeadAssignmentIds,
      participatingLeadAssignmentIds,
    };
  }

  async function evaluateWorkerTurnPeerState(params: {
    sessionId: string;
    deliveredTurn?: ActiveTurnDeliveredSnapshot | null;
    finalText: string;
    status: 'done' | 'error';
    turnKey?: string;
  }): Promise<OrcaWorkerTurnPeerEvaluation> {
    if (!checkEnabled()) {
      return {
        enabled: false,
        enteredLeadAssignmentIds: [],
        resumedLeadAssignmentIds: [],
        waitingLeadAssignmentIds: [],
        uncertainLeadAssignmentIds: [],
        suppressedReaskQuestionIds: [],
        notifiedMissingReplyQuestionIds: [],
        notifiedMutualWaitKeys: [],
        isPurePeerTurn: false,
      };
    }
    await flushPendingDeliveryConfirmations();
    const ctx = await deps.resolveTeamContext(params.sessionId);
    if (!ctx || ctx.role !== 'worker') {
      return {
        enabled: false,
        enteredLeadAssignmentIds: [],
        resumedLeadAssignmentIds: [],
        waitingLeadAssignmentIds: [],
        uncertainLeadAssignmentIds: [],
        suppressedReaskQuestionIds: [],
        notifiedMissingReplyQuestionIds: [],
        notifiedMutualWaitKeys: [],
        isPurePeerTurn: false,
      };
    }
    const includeMessageIds: string[] = [];
    const turnClientIds = new Set<string>();
    for (const entry of params.deliveredTurn?.inputs ?? []) {
      if (entry.clientId) turnClientIds.add(entry.clientId);
      if (entry.sourceKind === 'orca-peer') {
        const msgId = entry.orcaPeer?.teamMessageId ?? entry.clientId;
        if (msgId) includeMessageIds.push(msgId);
        for (const alias of entry.mergedClientIds ?? []) {
          if (alias) includeMessageIds.push(alias);
        }
        for (const targetId of entry.orcaPeer?.replyToMessageIds ?? []) {
          if (targetId) includeMessageIds.push(targetId);
        }
        if (entry.orcaPeer?.replyToMessageId) {
          includeMessageIds.push(entry.orcaPeer.replyToMessageId);
        }
      } else if (entry.sourceKind !== 'orca-lead') {
        includeMessageIds.push(...parseNoticeQuestionIds(entry.clientId, ALL_WAIT_NOTICE_PREFIXES));
      }
    }
    const excludeNoticeClientIds: string[] = [];
    const liveActive = deps.getCoordinator()?.getActiveTurnDeliveredInputs(params.sessionId) ?? null;
    if (liveActive && liveActive.inputs.length > 0) {
      for (const entry of liveActive.inputs) {
        if (entry.clientId && turnClientIds.has(entry.clientId)) continue;
        if (entry.sourceKind === 'orca-peer') {
          const msgId = entry.orcaPeer?.teamMessageId ?? entry.clientId;
          if (msgId) includeMessageIds.push(msgId);
          for (const targetId of entry.orcaPeer?.replyToMessageIds ?? []) {
            if (targetId) includeMessageIds.push(targetId);
          }
          if (entry.orcaPeer?.replyToMessageId) {
            includeMessageIds.push(entry.orcaPeer.replyToMessageId);
          }
        } else if (entry.sourceKind !== 'orca-lead') {
          const nextTurnNoticeIds = parseNoticeQuestionIds(entry.clientId, ALL_WAIT_NOTICE_PREFIXES);
          if (nextTurnNoticeIds.length > 0) {
            excludeNoticeClientIds.push(entry.clientId);
            includeMessageIds.push(...nextTurnNoticeIds);
          }
        }
      }
    }

    const [roster, graphData] = await Promise.all([
      deps.resolveTeamById(ctx.teamId),
      deps.store.listTeamPeerGraph({
        teamId: ctx.teamId,
        mode: 'wait',
        ...(includeMessageIds.length > 0 ? { includeMessageIds } : {}),
        ...(excludeNoticeClientIds.length > 0 ? { excludeNoticeClientIds } : {}),
      }),
    ]);
    const graph = analyzeTeamPeerGraph(
      graphData.links,
      graphData.messages,
      graphData.closedByNoticeQuestionIds,
    );
    const workerBySession = new Map((roster?.workers ?? []).map((w) => [w.sessionId, w]));

    const resumedLeadSet = new Set<string>();
    const deliveredInputPeerIds = new Set<string>();
    const deliveredNoticeQuestionIds = new Set<string>();

    for (const entry of params.deliveredTurn?.inputs ?? []) {
      if (entry.sourceKind === 'orca-lead') {
        continue;
      } else if (entry.sourceKind === 'orca-peer') {
        const canonicalEntryId = graph.canonicalId(entry.orcaPeer?.teamMessageId ?? entry.clientId);
        deliveredInputPeerIds.add(canonicalEntryId);
        for (const alias of entry.mergedClientIds ?? []) {
          deliveredInputPeerIds.add(graph.canonicalId(alias));
        }
        const msgRec = graph.messagesById.get(canonicalEntryId);
        const replyTargets = [
          ...(entry.orcaPeer?.replyToMessageIds ?? []),
          ...(entry.orcaPeer?.replyToMessageId ? [entry.orcaPeer.replyToMessageId] : []),
          ...(msgRec?.replyToMessageIds ?? []),
        ];
        for (const rawTarget of replyTargets) {
          const q = graph.messagesById.get(graph.canonicalId(rawTarget)) ?? graph.messagesById.get(rawTarget);
          if (q && q.senderSessionId === params.sessionId && q.assignmentId) {
            resumedLeadSet.add(q.assignmentId);
          }
        }
      } else {
        for (const qId of parseNoticeQuestionIds(entry.clientId, ALL_WAIT_NOTICE_PREFIXES)) {
          const canonQ = graph.canonicalId(qId);
          deliveredNoticeQuestionIds.add(qId);
          deliveredNoticeQuestionIds.add(canonQ);
          const q = graph.messagesById.get(canonQ) ?? graph.messagesById.get(qId);
          if (q && q.senderSessionId === params.sessionId && q.assignmentId) {
            resumedLeadSet.add(q.assignmentId);
          }
        }
      }
    }
    const enteredLeadSet = new Set<string>(
      resolveEnteredLeadAssignmentIds(params.deliveredTurn?.inputs ?? [], resumedLeadSet),
    );

    const mutualCycles = graph.detectIdleMutualWaitCycles(
      roster,
      params.sessionId,
      deliveredInputPeerIds,
      deliveredNoticeQuestionIds,
    );
    const mutualQuestionIds = new Set<string>();
    for (const cycle of mutualCycles) {
      for (const q of cycle.questions) mutualQuestionIds.add(q.id);
    }
    const notifiedMutualWaitKeys = roster
      ? await emitMutualWaitNotices(roster, mutualCycles).catch(() => [])
      : [];

    const activeReachable = graph.computeActiveReachableNodes(
      roster,
      params.sessionId,
      deliveredInputPeerIds,
      deliveredNoticeQuestionIds,
    );

    const waitingLeadSet = new Set<string>();
    const uncertainLeadSet = new Set<string>();
    const suppressedReaskSet = new Set<string>();

    const outgoingRequests = graphData.messages.filter(
      (msg) =>
        msg.channelKind === 'peer'
        && msg.expectsReply
        && msg.senderSessionId === params.sessionId,
    );
    const hasActiveDownstreamWait = (excludePeerSessionId?: string): boolean => {
      for (const q of outgoingRequests) {
        if (excludePeerSessionId && q.recipientSessionId === excludePeerSessionId) continue;
        const wait = graph.classifyOutgoingWait(q, deliveredInputPeerIds, deliveredNoticeQuestionIds, params.sessionId);
        if (wait === 'reply_queued' || wait === 'request_uncertain' || wait === 'reply_uncertain') {
          return true;
        }
        if (wait === 'awaiting_reply') {
          const recipient = workerBySession.get(q.recipientSessionId);
          const activeEpoch = graph.activeLinkEpochByPair.get(pairKey(q.senderSessionId, q.recipientSessionId));
          if (
            recipient
            && isWorkerActiveStatus(recipient.status)
            && activeEpoch !== undefined
            && q.linkEpoch === activeEpoch
            && !mutualQuestionIds.has(q.id)
            && (q.deliveryStatus === 'queued' || activeReachable.has(q.recipientSessionId))
          ) {
            return true;
          }
        }
      }
      return false;
    };

    for (const q of outgoingRequests) {
      const wait = graph.classifyOutgoingWait(q, deliveredInputPeerIds, deliveredNoticeQuestionIds, params.sessionId);
      const bucket = q.assignmentId ?? '__default__';
      if (wait === 'reply_queued') {
        suppressedReaskSet.add(q.id);
        waitingLeadSet.add(bucket);
      } else if (wait === 'request_uncertain' || wait === 'reply_uncertain') {
        uncertainLeadSet.add(bucket);
        waitingLeadSet.add(bucket);
      } else if (wait === 'awaiting_reply') {
        if (deliveredNoticeQuestionIds.has(q.id)) continue;
        const recipient = workerBySession.get(q.recipientSessionId);
        const activeEpoch = graph.activeLinkEpochByPair.get(pairKey(q.senderSessionId, q.recipientSessionId));
        const linkValid = Boolean(
          recipient
          && isWorkerActiveStatus(recipient.status)
          && activeEpoch !== undefined
          && q.linkEpoch === activeEpoch,
        );
        if (!linkValid) continue;
        if (mutualQuestionIds.has(q.id)) {
          waitingLeadSet.add(bucket);
          continue;
        }
        const recipientCanStillReply =
          q.deliveryStatus === 'queued'
          || activeReachable.has(q.recipientSessionId);
        if (recipientCanStillReply) {
          waitingLeadSet.add(bucket);
        }
      }
    }

    const notifiedMissingReplyQuestionIds: string[] = [];
    const hasOwnPendingQueue = sessionHasPendingQueueWork(params.sessionId);
    const incomingAcceptedOpen = graphData.messages.filter((msg) => {
      if (
        msg.channelKind !== 'peer'
        || !msg.expectsReply
        || msg.recipientSessionId !== params.sessionId
        || (msg.deliveryStatus !== 'accepted' && msg.deliveryStatus !== 'delivered')
      ) {
        return false;
      }
      return graph.classifyOutgoingWait(msg, deliveredInputPeerIds, deliveredNoticeQuestionIds) === 'awaiting_reply';
    });

    if (incomingAcceptedOpen.length > 0 && !hasOwnPendingQueue && deps.dispatchHostNotice) {
      const groupedBySender = new Map<string, OrcaTeamMessageRecord[]>();
      for (const q of incomingAcceptedOpen) {
        if (mutualQuestionIds.has(q.id)) continue;
        if (notifiedMissingReplyIds.has(q.id)) continue;
        const activeEpoch = graph.activeLinkEpochByPair.get(pairKey(q.senderSessionId, q.recipientSessionId));
        if (activeEpoch === undefined || q.linkEpoch !== activeEpoch) continue;
        const senderWorker = workerBySession.get(q.senderSessionId);
        if (!senderWorker || !isWorkerActiveStatus(senderWorker.status)) continue;
        if (hasActiveDownstreamWait(undefined)) continue;
        const list = groupedBySender.get(q.senderSessionId) ?? [];
        list.push(q);
        groupedBySender.set(q.senderSessionId, list);
      }

      const explicitReplies: ExplicitTurnReply[] = [];
      for (const entry of params.deliveredTurn?.inputs ?? []) {
        if (entry.sourceKind !== 'orca-peer' || !entry.senderSessionId) continue;
        const canonIn = graph.canonicalId(entry.orcaPeer?.teamMessageId ?? entry.clientId);
        const replies = (graph.repliesByQuestionId.get(canonIn) ?? []).filter(
          (r) =>
            r.senderSessionId === params.sessionId
            && r.recipientSessionId === entry.senderSessionId
            && (r.deliveryStatus === 'accepted' || r.deliveryStatus === 'delivered' || r.deliveryStatus === 'queued'),
        );
        for (const r of replies) {
          explicitReplies.push({
            targetSessionId: r.recipientSessionId,
            replyToMessageIds: [...new Set([...r.replyToMessageIds, canonIn, entry.clientId])],
            delivered: true,
          });
        }
      }

      const attribution = params.deliveredTurn
        ? evaluateOrcaTurnAttribution({
            snapshot: params.deliveredTurn,
            explicitReplies,
            hasExecutableFollowUp: false,
            hasExplicitLeadReport: false,
          })
        : null;

      for (const [senderSessionId, missingQs] of groupedBySender.entries()) {
        const sortedIds = missingQs.map((q) => q.id).sort();
        const includeFinalText = Boolean(
          attribution?.canAutoForwardFinalTextToPeer
          && attribution.purePeerSenderSessionId === senderSessionId
          && params.status === 'done'
          && params.finalText.trim().length > 0,
        );
        const senderLabel = ctx.workerLabel ?? params.sessionId;
        const clientId =
          sortedIds.length === 1
            ? `orca-peer-noreply:${sortedIds[0]}`
            : `orca-peer-noreply:${sortedIds.join(',')}`;
        const rawContent = includeFinalText
          ? `[Host fallback: ${senderLabel} ended its turn without explicit send_to_peer for ${sortedIds.join(', ')}]\n\n${params.finalText.trim()}`
          : `Worker ${senderLabel} ended its turn with no follow-up and did not reply to ${sortedIds.join(', ')}.`;
        const agentText =
          `[Orca Host Notice (kind: peer_missing_reply, from_worker: ${senderLabel}, ` +
          `missing_message_ids: ${sortedIds.join(',')}, includes_final_text: ${includeFinalText})]\n${rawContent}`;
        const noticeRes = await deliverHostNoticeOnce({
          targetSessionId: senderSessionId,
          clientId,
          rawContent,
          agentText,
          senderLabel: 'Orca Host',
          context: `peer_missing_reply/${sortedIds.join(',')}`,
        });
        if (noticeRes.ok) {
          for (const id of sortedIds) notifiedMissingReplyIds.add(id);
          notifiedMissingReplyQuestionIds.push(...sortedIds);
        }
      }
    }

    const isPurePeerTurn =
      enteredLeadSet.size === 0
      && resumedLeadSet.size === 0
      && Boolean(
        params.deliveredTurn?.inputs.length
        && params.deliveredTurn.inputs.every((entry) => entry.sourceKind === 'orca-peer'),
      );

    return {
      enabled: true,
      enteredLeadAssignmentIds: [...enteredLeadSet],
      resumedLeadAssignmentIds: [...resumedLeadSet],
      waitingLeadAssignmentIds: [...waitingLeadSet],
      uncertainLeadAssignmentIds: [...uncertainLeadSet],
      suppressedReaskQuestionIds: [...suppressedReaskSet],
      notifiedMissingReplyQuestionIds,
      notifiedMutualWaitKeys,
      isPurePeerTurn,
    };
  }

  async function recoverPeerCollabOnStartup(params?: {
    teamId?: string;
  }): Promise<OrcaPeerCollabStartupRecoveryResult> {
    if (!checkEnabled()) {
      return {
        enabled: false,
        teamIds: [],
        restoredSessions: [],
        resumedSessions: [],
        notifiedVoidMessageIds: [],
        notifiedReviewKeys: [],
        reviewNoticeReceipts: [],
        notifiedWaitKeys: [],
        notifiedMutualWaitKeys: [],
      };
    }
    await flushPendingDeliveryConfirmations();
    const teamIds = params?.teamId
      ? [params.teamId]
      : await deps.store.listActivePeerCollabTeams();
    const coordinator = deps.getCoordinator();
    const restoredSessions: string[] = [];
    const resumedSessions: string[] = [];
    const notifiedVoidMessageIds: string[] = [];
    const notifiedReviewKeys: string[] = [];
    const reviewNoticeReceipts: OrcaPendingReviewNoticeResult[] = [];
    const notifiedWaitKeys: string[] = [];
    const notifiedMutualWaitKeys: string[] = [];

    for (const teamId of teamIds) {
      const roster = await deps.resolveTeamById(teamId).catch(() => null);
      if (!roster || roster.status !== 'active') continue;
      const localWorkers = roster.workers.filter((w) => isWorkerActiveStatus(w.status) && !w.isRemote);
      const sessionIds = [roster.leadSessionId, ...localWorkers.map((w) => w.sessionId)];

      if (coordinator) {
        for (const sid of sessionIds) {
          try {
            await coordinator.ensureQueueRestored(sid);
            restoredSessions.push(sid);
          } catch {
          }
        }
      }

      const voidRes = await flushPendingVoidNotices({ teamId }).catch(() => ({ notifiedMessageIds: [] }));
      notifiedVoidMessageIds.push(...voidRes.notifiedMessageIds);

      if (coordinator) {
        for (const worker of localWorkers) {
          const sid = worker.sessionId;
          const hasRunnableItems = coordinator.hasQueuedItemWhere(
            sid,
            (item) => !item.held && !isUncertainPeerSteerItem(item),
          );
          if (!isSessionCurrentlyWorking(sid) && hasRunnableItems) {
            const resumed = deps.resumeWorkerQueueForRecovery
              ? deps.resumeWorkerQueueForRecovery(sid)
              : coordinator.resumeRestoredQueueForStartup(sid);
            if (resumed) resumedSessions.push(sid);
          }
        }
      }

      const graphData = await deps.store.listTeamPeerGraph({ teamId, mode: 'wait' });
      const graph = analyzeTeamPeerGraph(
        graphData.links,
        graphData.messages,
        graphData.closedByNoticeQuestionIds,
      );
      const cycles = graph.detectIdleMutualWaitCycles(roster);
      const mutualKeys = await emitMutualWaitNotices(roster, cycles).catch(() => []);
      notifiedMutualWaitKeys.push(...mutualKeys);
      const mutualQIds = new Set<string>(cycles.flatMap((c) => c.questions.map((q) => q.id)));
      const activeReachable = graph.computeActiveReachableNodes(roster);

      if (deps.dispatchHostNotice) {
        const workerBySession = new Map(roster.workers.map((w) => [w.sessionId, w]));
        for (const msg of graphData.messages) {
          if (
            msg.channelKind !== 'peer'
            || !msg.expectsReply
            || (msg.deliveryStatus !== 'accepted' && msg.deliveryStatus !== 'delivered')
          ) {
            continue;
          }
          if (mutualQIds.has(msg.id)) continue;
          if (graph.classifyOutgoingWait(msg) !== 'awaiting_reply') continue;
          const recipient = workerBySession.get(msg.recipientSessionId);
          const activeEpoch = graph.activeLinkEpochByPair.get(pairKey(msg.senderSessionId, msg.recipientSessionId));
          const recipientGoneOrDisconnected =
            !recipient
            || !isWorkerActiveStatus(recipient.status)
            || activeEpoch === undefined
            || msg.linkEpoch !== activeEpoch;
          const recipientIdleNoFollowUp =
            !recipientGoneOrDisconnected
            && !activeReachable.has(msg.recipientSessionId);
          if (!recipientGoneOrDisconnected && !recipientIdleNoFollowUp) continue;
          const kind = recipientGoneOrDisconnected ? 'peer_unavailable_unanswered' : 'peer_missing_reply';
          const clientId = recipientGoneOrDisconnected
            ? `orca-peer-archived:${msg.id}`
            : `orca-peer-noreply:${msg.id}`;
          const rawContent = recipientGoneOrDisconnected
            ? `Peer ${msg.recipientSessionId} is no longer connected/active to reply to ${msg.id}.`
            : `Peer ${msg.recipientSessionId} recovered idle with no follow-up and did not reply to ${msg.id}.`;
          const agentText =
            `[Orca Host Notice (kind: ${kind}, message_id: ${msg.id}, recipient: ${msg.recipientSessionId}` +
            `${msg.assignmentId ? `, assignment_id: ${msg.assignmentId}` : ''})]\n${rawContent}`;
          const noticeRes = await deliverHostNoticeOnce({
            targetSessionId: msg.senderSessionId,
            clientId,
            rawContent,
            agentText,
            senderLabel: 'Orca Host',
            context: `peer_recovery_wait/${msg.id}`,
          });
          if (noticeRes.ok) notifiedWaitKeys.push(msg.id);
        }
      }

      const reviewOutcome = await emitPendingReviewNoticesForTeam(teamId).catch(() => ({
        notifiedKeys: [] as string[],
        receipts: [] as OrcaPendingReviewNoticeResult[],
      }));
      notifiedReviewKeys.push(...reviewOutcome.notifiedKeys);
      reviewNoticeReceipts.push(...reviewOutcome.receipts);
    }

    return {
      enabled: true,
      teamIds,
      restoredSessions,
      resumedSessions,
      notifiedVoidMessageIds,
      notifiedReviewKeys,
      reviewNoticeReceipts,
      notifiedWaitKeys,
      notifiedMutualWaitKeys,
    };
  }

  async function handlePeerCollabHotDisabled(params: {
    teamId: string;
  }): Promise<OrcaPeerHotOffResult> {
    await flushPendingDeliveryConfirmations();
    const roster = await deps.resolveTeamById(params.teamId).catch(() => null);
    const affectedSessions = new Set<string>((roster?.workers ?? []).map((w) => w.sessionId));
    const evidence = await collectDisconnectQueueEvidence(affectedSessions);
    const voidedMessages = await deps.store.voidPendingForTeam({
      teamId: params.teamId,
      reasonCode: 'PEER_COLLAB_DISABLED',
      reasonMessage: 'Orca peer collaboration was disabled',
      ...(evidence.excludeMessageIds.length > 0 ? { excludeMessageIds: evidence.excludeMessageIds } : {}),
      ...(evidence.confirmedQueuedMessageIds.length > 0
        ? { confirmedQueuedMessageIds: evidence.confirmedQueuedMessageIds }
        : {}),
      now: now(),
    });
    for (const msg of voidedMessages) {
      discardFromCoordinator(msg.recipientSessionId, msg.id);
    }
    await emitVoidNoticesOnce(voidedMessages);

    const notifiedWaitQuestionIds: string[] = [];
    if (deps.dispatchHostNotice) {
      const graphData = await deps.store.listTeamPeerGraph({ teamId: params.teamId, mode: 'wait' }).catch(() => null);
      if (graphData) {
        const graph = analyzeTeamPeerGraph(
          graphData.links,
          graphData.messages,
          graphData.closedByNoticeQuestionIds,
        );
        for (const msg of graphData.messages) {
          if (
            msg.channelKind !== 'peer'
            || !msg.expectsReply
            || (msg.deliveryStatus !== 'accepted' && msg.deliveryStatus !== 'delivered')
          ) {
            continue;
          }
          if (graph.classifyOutgoingWait(msg) !== 'awaiting_reply') continue;
          const rawContent = `Orca peer collaboration was disabled while waiting for reply to ${msg.id}.`;
          const agentText =
            `[Orca Host Notice (kind: peer_collab_disabled, message_id: ${msg.id}, recipient: ${msg.recipientSessionId}` +
            `${msg.assignmentId ? `, assignment_id: ${msg.assignmentId}` : ''})]\n${rawContent}`;
          const res = await deliverHostNoticeOnce({
            targetSessionId: msg.senderSessionId,
            clientId: `orca-peer-hotoff:${msg.id}`,
            rawContent,
            agentText,
            senderLabel: 'Orca Host',
            context: `peer_hotoff_wait/${msg.id}`,
          });
          if (res.ok) notifiedWaitQuestionIds.push(msg.id);
        }
      }
    }
    return { voidedMessages, notifiedWaitQuestionIds };
  }

  async function listTeamMessages(params: {
    teamId: string;
    callerSessionId: string;
    channelKind?: OrcaTeamMessageChannelKind;
    limit?: number;
    summaryMaxChars?: number;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled', messages: [] as [] };
    }
    await flushPendingDeliveryConfirmations();
    const callerCtx = await deps.resolveTeamContext(params.callerSessionId);
    if (!callerCtx || callerCtx.teamId !== params.teamId) {
      return { ok: false as const, errorCode: 'NOT_AUTHORIZED', message: 'Caller does not belong to this team', messages: [] as [] };
    }
    const messages = await deps.store.listMessages({
      teamId: params.teamId,
      callerSessionId: params.callerSessionId,
      callerRole: callerCtx.role,
      ...(params.channelKind ? { channelKind: params.channelKind } : {}),
      ...(params.limit !== undefined ? { limit: params.limit } : {}),
      ...(params.summaryMaxChars !== undefined ? { summaryMaxChars: params.summaryMaxChars } : {}),
    });
    return { ok: true as const, messages };
  }

  async function getTeamMessageDetail(params: {
    teamId: string;
    messageId: string;
    callerSessionId: string;
  }) {
    if (!checkEnabled()) {
      return { ok: false as const, errorCode: 'PEER_COLLAB_DISABLED', message: 'Orca peer collaboration is disabled' };
    }
    await flushPendingDeliveryConfirmations();
    const callerCtx = await deps.resolveTeamContext(params.callerSessionId);
    if (!callerCtx || callerCtx.teamId !== params.teamId) {
      return { ok: false as const, errorCode: 'NOT_AUTHORIZED', message: 'Caller does not belong to this team' };
    }
    const res = await deps.store.getMessageById({
      teamId: params.teamId,
      messageId: params.messageId,
      callerSessionId: params.callerSessionId,
      callerRole: callerCtx.role,
    });
    if (!res.ok) {
      return { ok: false as const, errorCode: res.errorCode, message: res.message };
    }
    if (!res.message) {
      return { ok: false as const, errorCode: 'NOT_FOUND', message: 'Team message not found' };
    }
    if (isInvalidatedPeerMessageStatus(res.message.deliveryStatus)) {
      return {
        ok: false as const,
        errorCode: 'MESSAGE_BODY_UNAVAILABLE',
        message: 'Message body is unavailable because the message was cancelled, merged, or voided',
        record: { ...res.message, body: '' },
      };
    }
    return { ok: true as const, message: res.message };
  }

  async function authorizeSessionQueueRead(
    targetSessionId: string,
    callerSessionId?: string,
  ): Promise<OrcaPeerAuthVerdict> {
    if (!checkEnabled()) return { allowed: true };
    if (!callerSessionId || callerSessionId === targetSessionId) return { allowed: true };
    const [targetCtx, callerCtx] = await Promise.all([
      deps.resolveTeamContext(targetSessionId),
      deps.resolveTeamContext(callerSessionId),
    ]);
    if (!targetCtx) return { allowed: true };
    if (!callerCtx || callerCtx.teamId !== targetCtx.teamId) {
      return {
        allowed: false,
        errorCode: 'NOT_AUTHORIZED',
        message: 'Cross-team or external direct queue inspection is not authorized for Orca team members',
      };
    }
    if (callerCtx.role === 'lead') return { allowed: true };
    return {
      allowed: false,
      errorCode: 'NOT_AUTHORIZED',
      message: 'Orca workers cannot directly inspect another team member raw session queue',
    };
  }

  async function authorizeOrdinarySessionSend(
    targetSessionId: string,
    callerSessionId?: string,
  ): Promise<OrcaPeerAuthVerdict> {
    if (!checkEnabled()) return { allowed: true };
    if (!callerSessionId || callerSessionId === targetSessionId) return { allowed: true };
    const [targetCtx, callerCtx] = await Promise.all([
      deps.resolveTeamContext(targetSessionId),
      deps.resolveTeamContext(callerSessionId),
    ]);
    if (callerCtx?.role === 'worker' && targetCtx) {
      return {
        allowed: false,
        errorCode: 'NOT_AUTHORIZED',
        message: 'Orca workers cannot bypass team links via ordinary session send',
      };
    }
    if (targetCtx?.role === 'worker' && callerCtx && callerCtx.teamId !== targetCtx.teamId) {
      return {
        allowed: false,
        errorCode: 'NOT_AUTHORIZED',
        message: 'Cross-team ordinary session send to an Orca worker is not authorized',
      };
    }
    return { allowed: true };
  }

  return {
    isEnabled: checkEnabled,
    setTeamLinks,
    listTeamLinks,
    sendPeerMessage,
    recordLeadReportAdoption,
    getLeadReportAdoption,
    getPeerQueueStatus,
    editPeerQueuedMessage,
    cancelPeerQueuedMessage,
    mergePeerQueuedMessages,
    verifyRestoredPeerQueueItems,
    validatePeerDequeue,
    confirmPeerMessageDelivered,
    markPeerMessageUncertain,
    reconcileUndispatchedPeerMessage,
    flushPendingVoidNotices,
    handleWorkerArchivedOrRemoved,
    listTeamMessages,
    getTeamMessageDetail,
    listPendingReportReviews,
    flushPendingReviewNotices,
    resolveTurnLeadAssignments,
    evaluateWorkerTurnPeerState,
    recoverPeerCollabOnStartup,
    handlePeerCollabHotDisabled,
    authorizeSessionQueueRead,
    authorizeOrdinarySessionSend,
  };
}

export function createDbOrcaTeamResolvers(options?: {
  supportsPeerCollab?: (worker: { sessionId: string; isRemote: boolean }) => boolean;
}): Pick<OrcaPeerCollabHubDeps, 'resolveTeamContext' | 'resolveTeamById'> {
  const checkSupport = options?.supportsPeerCollab ?? (({ isRemote }) => !isRemote);
  return {
    resolveTeamContext: async (sessionId: string): Promise<OrcaPeerTeamMemberContext | null> => {
      const workerTeam = await getTeamByWorkerSession(sessionId).catch(() => null);
      if (workerTeam) {
        const workers = await listWorkersByTeamIncludingArchived(workerTeam.id).catch(() => []);
        const worker = workers.find((w) => w.sessionId === sessionId);
        const isRemote = Boolean(worker?.executionDevice);
        return {
          teamId: workerTeam.id,
          leadSessionId: workerTeam.leadSessionId,
          role: 'worker',
          ...(worker ? { workerId: worker.id, workerLabel: worker.label ?? worker.role ?? worker.sessionId, workerStatus: worker.status } : {}),
          isRemote,
          supportsPeerCollab: checkSupport({ sessionId, isRemote }),
        };
      }
      const leadTeam = await getActiveTeamByLead(sessionId).catch(() => null);
      if (leadTeam) {
        return {
          teamId: leadTeam.id,
          leadSessionId: leadTeam.leadSessionId,
          role: 'lead',
          isRemote: false,
          supportsPeerCollab: true,
        };
      }
      return null;
    },
    resolveTeamById: async (teamId: string): Promise<OrcaPeerTeamRoster | null> => {
      const team = await getTeamById(teamId).catch(() => null);
      if (!team) return null;
      const workers = await listWorkersByTeamIncludingArchived(team.id).catch(() => []);
      return {
        teamId: team.id,
        leadSessionId: team.leadSessionId,
        status: team.status,
        workers: workers.map((worker) => {
          const isRemote = Boolean(worker.executionDevice);
          return {
            workerId: worker.id,
            sessionId: worker.sessionId,
            label: worker.label ?? worker.role ?? worker.sessionId,
            status: worker.status,
            isRemote,
            supportsPeerCollab: checkSupport({ sessionId: worker.sessionId, isRemote }),
          };
        }),
      };
    },
  };
}
