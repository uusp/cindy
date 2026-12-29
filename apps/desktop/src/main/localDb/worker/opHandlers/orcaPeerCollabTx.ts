import type Database from 'better-sqlite3';

export type OrcaTeamLinkStatus = 'active' | 'disconnected';
export type OrcaTeamLinkDecisionSource = 'user' | 'lead';
export type OrcaTeamMessageChannelKind = 'peer' | 'lead_report';
export type OrcaTeamMessageKind = 'request' | 'notice' | 'reply' | 'correction' | 'report';
export type OrcaTeamMessageDeliveryMode = 'queue' | 'steer';
export type OrcaTeamMessageDeliveryStatus =
  | 'pending'
  | 'queued'
  | 'accepted'
  | 'delivered'
  | 'uncertain'
  | 'rejected'
  | 'cancelled'
  | 'voided_disconnected'
  | 'merged'
  | 'recorded';

export interface OrcaTeamLinkRecord {
  id: string;
  teamId: string;
  memberASessionId: string;
  memberBSessionId: string;
  status: OrcaTeamLinkStatus;
  decisionSource: OrcaTeamLinkDecisionSource;
  linkEpoch: number;
  createdAt: number;
  updatedAt: number;
}

export type OrcaReviewNoticeRecipientRole = 'lead' | 'reporter';
export type OrcaReviewNoticeDeliveryState =
  | 'not_sent'
  | 'queued'
  | 'active'
  | 'accepted'
  | 'skipped_inactive'
  | 'rejected'
  | 'unknown';

export interface OrcaReviewNoticeStoredReceipt {
  clientId: string;
  targetSessionId: string;
  state: Exclude<OrcaReviewNoticeDeliveryState, 'not_sent'>;
  errorCode?: string;
  updatedAt: number;
}

export interface OrcaReviewNoticePairReceipts {
  lead?: OrcaReviewNoticeStoredReceipt;
  reporter?: OrcaReviewNoticeStoredReceipt;
}

export interface OrcaTeamMessageReferences {
  replyToMessageIds?: string[];
  correctsMessageId?: string;
  adoptedMessageIds?: string[];
  reviewNotices?: Record<string, OrcaReviewNoticePairReceipts>;
}

export interface OrcaTeamMessageRecord {
  id: string;
  teamId: string;
  senderSessionId: string;
  recipientSessionId: string;
  requestId: string;
  channelKind: OrcaTeamMessageChannelKind;
  linkEpoch: number | null;
  messageKind: OrcaTeamMessageKind;
  expectsReply: boolean;
  references: OrcaTeamMessageReferences | null;
  replyToMessageIds: string[];
  replyToMessageId: string | null;
  correctsMessageId: string | null;
  adoptedMessageIds: string[];
  assignmentId: string | null;
  body: string;
  deliveryMode: OrcaTeamMessageDeliveryMode;
  deliveryStatus: OrcaTeamMessageDeliveryStatus;
  mergedIntoMessageId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  voidNotifiedAt: number | null;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface OrcaTeamLinkBatchChange {
  id: string;
  memberASessionId: string;
  memberBSessionId: string;
  action: 'connect' | 'disconnect';
}

export type OrcaPeerCollabTxArgs =
  | {
      action: 'setLinksBatch';
      teamId: string;
      actor: OrcaTeamLinkDecisionSource;
      now: number;
      changes: OrcaTeamLinkBatchChange[];
      excludeMessageIds?: string[];
      confirmedQueuedMessageIds?: string[];
    }
  | {
      action: 'listLinks';
      teamId: string;
      memberSessionId?: string;
      activeOnly?: boolean;
    }
  | {
      action: 'getLink';
      teamId: string;
      memberASessionId: string;
      memberBSessionId: string;
    }
  | {
      action: 'reservePeerMessage';
      id: string;
      teamId: string;
      senderSessionId: string;
      recipientSessionId: string;
      requestId: string;
      messageKind: 'request' | 'notice' | 'reply' | 'correction';
      expectsReply: boolean;
      replyToMessageIds?: string[];
      correctsMessageId?: string;
      assignmentId?: string | null;
      body: string;
      deliveryMode: OrcaTeamMessageDeliveryMode;
      now: number;
    }
  | {
      action: 'recordLeadReportAdoption';
      id: string;
      teamId: string;
      reporterSessionId: string;
      leadSessionId: string;
      reportId: string;
      adoptedMessageIds: string[];
      correctsMessageId?: string;
      summary?: string;
      now: number;
    }
  | {
      action: 'finalizeDelivery';
      id: string;
      nextStatus: 'queued' | 'accepted' | 'delivered' | 'uncertain' | 'rejected';
      allowFromVoidedOrUncertain?: boolean;
      mergedMessageIds?: string[];
      errorCode?: string | null;
      errorMessage?: string | null;
      now: number;
    }
  | {
      action: 'claimForDequeue';
      teamId?: string;
      messageId: string;
      mergedMessageIds?: string[];
      mergedBody?: string;
      expectedLinkEpoch?: number;
      markAccepted?: boolean;
      now: number;
    }
  | {
      action: 'inspectPeerQueueItems';
      messageIds: string[];
      voidStale?: boolean;
      now: number;
    }
  | {
      action: 'editMessage';
      teamId: string;
      messageId: string;
      callerSessionId: string;
      body: string;
      expectedRevision?: number;
      now: number;
    }
  | {
      action: 'cancelMessage';
      teamId: string;
      messageId: string;
      callerSessionId: string;
      now: number;
    }
  | {
      action: 'mergeMessages';
      teamId: string;
      survivorMessageId: string;
      absorbedMessageIds: string[];
      callerSessionId: string;
      mergedBody: string;
      allowAlreadyMerged?: boolean;
      now: number;
    }
  | {
      action: 'markVoidNotified';
      messageIds: string[];
      now: number;
    }
  | {
      action: 'listPendingVoidNotices';
      teamId?: string;
      limit?: number;
      afterCursor?: { createdAt: number; id: string };
    }
  | {
      action: 'voidPendingForMember';
      teamId: string;
      memberSessionId: string;
      reasonCode: string;
      reasonMessage: string;
      excludeMessageIds?: string[];
      confirmedQueuedMessageIds?: string[];
      now: number;
    }
  | {
      action: 'voidIfLinkStale';
      messageId: string;
      now: number;
    }
  | {
      action: 'listMessages';
      teamId: string;
      callerSessionId: string;
      callerRole: 'lead' | 'worker';
      channelKind?: OrcaTeamMessageChannelKind;
      limit?: number;
      summaryMaxChars?: number;
    }
  | {
      action: 'recordReviewNoticeReceipt';
      teamId: string;
      reportMessageId: string;
      correctionId: string;
      recipient: OrcaReviewNoticeRecipientRole;
      clientId: string;
      targetSessionId: string;
      state: Exclude<OrcaReviewNoticeDeliveryState, 'not_sent'>;
      errorCode?: string | null;
      now: number;
    }
  | {
      action: 'getMessageById';
      teamId: string;
      messageId: string;
      callerSessionId: string;
      callerRole: 'lead' | 'worker';
    }
  | {
      action: 'getLeadReportByReportId';
      teamId: string;
      reportId: string;
    }
  | {
      action: 'listTeamPeerGraph';
      teamId: string;
      mode?: 'full' | 'wait' | 'review';
      includeMessageIds?: string[];
      excludeNoticeClientIds?: string[];
    }
  | {
      action: 'getMessagesByIds';
      teamId: string;
      messageIds: string[];
      includeBody?: boolean;
    }
  | {
      action: 'listActivePeerCollabTeams';
    }
  | {
      action: 'voidPendingForTeam';
      teamId: string;
      reasonCode: string;
      reasonMessage: string;
      excludeMessageIds?: string[];
      confirmedQueuedMessageIds?: string[];
      now: number;
    };

export type OrcaPeerCollabTxResult =
  | {
      ok: true;
      links?: OrcaTeamLinkRecord[];
      link?: OrcaTeamLinkRecord | null;
      voidedMessages?: OrcaTeamMessageRecord[];
      deduplicated?: boolean;
      message?: OrcaTeamMessageRecord | null;
      effectiveMessage?: OrcaTeamMessageRecord | null;
      updated?: boolean;
      action?: 'allow';
      items?: Array<{
        id: string;
        state: 'actionable' | 'voided' | 'settled' | 'uncertain' | 'missing';
        message: OrcaTeamMessageRecord | null;
        activeLinkEpoch: number | null;
      }>;
      survivor?: OrcaTeamMessageRecord;
      absorbed?: OrcaTeamMessageRecord[];
      claimedIds?: string[];
      claimedMessages?: OrcaTeamMessageRecord[];
      messages?: OrcaTeamMessageRecord[];
      adoptedMessages?: OrcaTeamMessageRecord[];
      correctionsByAdoptedId?: Record<string, OrcaTeamMessageRecord[]>;
      closedByNoticeQuestionIds?: string[];
      teamIds?: string[];
    }
  | {
      ok: false;
      errorCode: string;
      message: string;
      action?: 'discard';
      lockedPair?: [string, string];
      existingMessage?: OrcaTeamMessageRecord;
      record?: OrcaTeamMessageRecord;
    };

export function runOrcaPeerCollabTransaction(
  db: Database.Database,
  raw: unknown,
): OrcaPeerCollabTxResult {
  const args = raw as OrcaPeerCollabTxArgs;
  if (!args || typeof args !== 'object' || typeof args.action !== 'string') {
    throw new Error('Invalid orcaPeerCollab transaction payload');
  }

  class RollbackResultError extends Error {
    readonly payload: OrcaPeerCollabTxResult;
    constructor(payload: OrcaPeerCollabTxResult) {
      super(payload.ok ? 'rollback' : payload.errorCode);
      this.payload = payload;
    }
  }

  function orderPair(a: string, b: string): [string, string] | null {
    const left = typeof a === 'string' ? a.trim() : '';
    const right = typeof b === 'string' ? b.trim() : '';
    if (!left || !right || left === right) return null;
    return left < right ? [left, right] : [right, left];
  }

  function normalizeIdList(rawIds: unknown): string[] {
    if (!Array.isArray(rawIds)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const entry of rawIds) {
      if (typeof entry !== 'string') continue;
      const trimmed = entry.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      result.push(trimmed);
    }
    return result;
  }

  const VALID_REVIEW_RECEIPT_STATES = new Set<Exclude<OrcaReviewNoticeDeliveryState, 'not_sent'>>([
    'queued',
    'active',
    'accepted',
    'skipped_inactive',
    'rejected',
    'unknown',
  ]);

  function isInvalidatedDeliveryStatus(status: unknown): boolean {
    return status === 'cancelled' || status === 'merged' || status === 'voided_disconnected';
  }

  function parseStoredReviewReceipt(rawEntry: unknown): OrcaReviewNoticeStoredReceipt | undefined {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) return undefined;
    const obj = rawEntry as Record<string, unknown>;
    const clientId = typeof obj.clientId === 'string' ? obj.clientId.trim() : '';
    const targetSessionId = typeof obj.targetSessionId === 'string' ? obj.targetSessionId.trim() : '';
    const state = typeof obj.state === 'string'
      ? (obj.state as Exclude<OrcaReviewNoticeDeliveryState, 'not_sent'>)
      : undefined;
    const updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : 0;
    if (!clientId || !targetSessionId || !state || !VALID_REVIEW_RECEIPT_STATES.has(state)) {
      return undefined;
    }
    const errorCode = typeof obj.errorCode === 'string' && obj.errorCode.trim().length > 0
      ? obj.errorCode.trim()
      : undefined;
    return {
      clientId,
      targetSessionId,
      state,
      ...(errorCode ? { errorCode } : {}),
      updatedAt,
    };
  }

  function parseReviewNotices(rawMap: unknown): Record<string, OrcaReviewNoticePairReceipts> | undefined {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return undefined;
    const out: Record<string, OrcaReviewNoticePairReceipts> = {};
    for (const [corrId, rawPair] of Object.entries(rawMap as Record<string, unknown>)) {
      const trimmedCorrId = corrId.trim();
      if (!trimmedCorrId || !rawPair || typeof rawPair !== 'object' || Array.isArray(rawPair)) continue;
      const pairObj = rawPair as Record<string, unknown>;
      const lead = parseStoredReviewReceipt(pairObj.lead);
      const reporter = parseStoredReviewReceipt(pairObj.reporter);
      if (!lead && !reporter) continue;
      out[trimmedCorrId] = {
        ...(lead ? { lead } : {}),
        ...(reporter ? { reporter } : {}),
      };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  function parseReferences(rawJson: unknown): OrcaTeamMessageReferences | null {
    if (typeof rawJson !== 'string' || !rawJson.trim()) return null;
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const replyToMessageIds = normalizeIdList(parsed.replyToMessageIds);
      const adoptedMessageIds = normalizeIdList(parsed.adoptedMessageIds);
      const correctsMessageId =
        typeof parsed.correctsMessageId === 'string' && parsed.correctsMessageId.trim().length > 0
          ? parsed.correctsMessageId.trim()
          : undefined;
      const reviewNotices = parseReviewNotices(parsed.reviewNotices);
      if (!replyToMessageIds.length && !adoptedMessageIds.length && !correctsMessageId && !reviewNotices) {
        return null;
      }
      return {
        ...(replyToMessageIds.length ? { replyToMessageIds } : {}),
        ...(correctsMessageId ? { correctsMessageId } : {}),
        ...(adoptedMessageIds.length ? { adoptedMessageIds } : {}),
        ...(reviewNotices ? { reviewNotices } : {}),
      };
    } catch {
      return null;
    }
  }

  function encodeReferences(refs: OrcaTeamMessageReferences): string | null {
    const replyToMessageIds = normalizeIdList(refs.replyToMessageIds);
    const adoptedMessageIds = normalizeIdList(refs.adoptedMessageIds);
    const correctsMessageId =
      typeof refs.correctsMessageId === 'string' && refs.correctsMessageId.trim().length > 0
        ? refs.correctsMessageId.trim()
        : undefined;
    const reviewNotices = parseReviewNotices(refs.reviewNotices);
    if (!replyToMessageIds.length && !adoptedMessageIds.length && !correctsMessageId && !reviewNotices) {
      return null;
    }
    return JSON.stringify({
      ...(replyToMessageIds.length ? { replyToMessageIds } : {}),
      ...(correctsMessageId ? { correctsMessageId } : {}),
      ...(adoptedMessageIds.length ? { adoptedMessageIds } : {}),
      ...(reviewNotices ? { reviewNotices } : {}),
    });
  }

  function formatBoundedSummaryText(raw: string, maxChars: number): string {
    const collapsed = raw.replace(/\s+/g, ' ').trim();
    if (!collapsed) return '';
    const chars = Array.from(collapsed);
    if (chars.length <= maxChars) return collapsed;
    return `${chars.slice(0, Math.max(1, maxChars - 1)).join('').trimEnd()}…`;
  }

  function toLinkRecord(row: Record<string, unknown>): OrcaTeamLinkRecord {
    return {
      id: String(row.id),
      teamId: String(row.team_id),
      memberASessionId: String(row.member_a_session_id),
      memberBSessionId: String(row.member_b_session_id),
      status: row.status === 'disconnected' ? 'disconnected' : 'active',
      decisionSource: row.decision_source === 'user' ? 'user' : 'lead',
      linkEpoch: Number(row.link_epoch),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  function toMessageRecord(row: Record<string, unknown>): OrcaTeamMessageRecord {
    const refs = parseReferences(row.references_json);
    const replyToMessageIds = refs?.replyToMessageIds ?? [];
    const adoptedMessageIds = refs?.adoptedMessageIds ?? [];
    const correctsMessageId = refs?.correctsMessageId ?? null;
    const deliveryStatus = row.delivery_status as OrcaTeamMessageDeliveryStatus;
    return {
      id: String(row.id),
      teamId: String(row.team_id),
      senderSessionId: String(row.sender_session_id),
      recipientSessionId: String(row.recipient_session_id),
      requestId: String(row.request_id),
      channelKind: row.channel_kind === 'lead_report' ? 'lead_report' : 'peer',
      linkEpoch: row.link_epoch === null || row.link_epoch === undefined ? null : Number(row.link_epoch),
      messageKind: row.message_kind as OrcaTeamMessageKind,
      expectsReply: Number(row.expects_reply) === 1,
      references: refs,
      replyToMessageIds,
      replyToMessageId: replyToMessageIds[0] ?? null,
      correctsMessageId,
      adoptedMessageIds,
      assignmentId: row.assignment_id === null || row.assignment_id === undefined ? null : String(row.assignment_id),
      body: isInvalidatedDeliveryStatus(deliveryStatus) ? '' : String(row.body),
      deliveryMode: row.delivery_mode === 'steer' ? 'steer' : 'queue',
      deliveryStatus,
      mergedIntoMessageId:
        row.merged_into_message_id === null || row.merged_into_message_id === undefined
          ? null
          : String(row.merged_into_message_id),
      errorCode: row.error_code === null || row.error_code === undefined ? null : String(row.error_code),
      errorMessage: row.error_message === null || row.error_message === undefined ? null : String(row.error_message),
      voidNotifiedAt:
        row.void_notified_at === null || row.void_notified_at === undefined ? null : Number(row.void_notified_at),
      revision: Number(row.revision),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  const selectLinkByPair = db.prepare(
    `SELECT * FROM orca_team_links WHERE team_id = ? AND member_a_session_id = ? AND member_b_session_id = ?`,
  );
  const selectMessageById = db.prepare(`SELECT * FROM orca_team_messages WHERE id = ?`);
  const selectMessageBySenderReq = db.prepare(
    `SELECT * FROM orca_team_messages WHERE team_id = ? AND sender_session_id = ? AND request_id = ?`,
  );

  function resolveMergedTarget(row: Record<string, unknown>): Record<string, unknown> {
    let current = row;
    const seen = new Set<string>([String(current.id)]);
    for (let hop = 0; hop < 16; hop += 1) {
      if (current.delivery_status !== 'merged' || typeof current.merged_into_message_id !== 'string') break;
      const nextId = current.merged_into_message_id;
      if (seen.has(nextId)) break;
      seen.add(nextId);
      const next = selectMessageById.get(nextId) as Record<string, unknown> | undefined;
      if (!next) break;
      current = next;
    }
    return current;
  }

  function hasConfirmedSteerReceipt(recipientSessionId: string, messageId: string): boolean {
    try {
      const found = db
        .prepare(
          `SELECT 1 FROM messages
           WHERE session_id = ? AND client_id = ? AND role = 'user' AND rewind_at IS NULL
             AND json_extract(agent_meta, '$.delivery') = 'steer'
           LIMIT 1`,
        )
        .get(recipientSessionId, messageId);
      return Boolean(found);
    } catch {
      return false;
    }
  }

  function promoteConfirmedSteerRow(row: Record<string, unknown>, now: number): Record<string, unknown> {
    db.prepare(
      `UPDATE orca_team_messages
       SET delivery_status = 'accepted', error_code = NULL, error_message = NULL, updated_at = ?
       WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
    ).run(now, String(row.id));
    return (selectMessageById.get(String(row.id)) as Record<string, unknown> | undefined) ?? row;
  }

  function hasActiveUserMessageRow(recipientSessionId: string, messageId: string): boolean {
    try {
      const found = db
        .prepare(
          `SELECT 1 FROM messages
           WHERE session_id = ? AND client_id = ? AND role = 'user' AND rewind_at IS NULL
           LIMIT 1`,
        )
        .get(recipientSessionId, messageId);
      return Boolean(found);
    } catch {
      return false;
    }
  }

  function readPlainQueuedClientIdsFromSnapshot(
    recipientSessionId: string,
    cache: Map<string, Set<string>>,
  ): Set<string> {
    const existing = cache.get(recipientSessionId);
    if (existing) return existing;
    const ids = new Set<string>();
    try {
      const snap = db
        .prepare(`SELECT payload FROM agent_input_queue_snapshots WHERE session_id = ?`)
        .get(recipientSessionId) as { payload?: unknown } | undefined;
      if (snap && typeof snap.payload === 'string') {
        const parsed = JSON.parse(snap.payload);
        if (Array.isArray(parsed)) {
          const acceptedReplayIds = new Set<string>();
          for (const entry of parsed) {
            if (
              entry
              && typeof entry === 'object'
              && (entry as Record<string, unknown>).type === 'accepted-history-replay'
              && typeof (entry as Record<string, unknown>).clientId === 'string'
            ) {
              acceptedReplayIds.add(String((entry as Record<string, unknown>).clientId));
            }
          }
          for (const rawEntry of parsed) {
            if (!rawEntry || typeof rawEntry !== 'object') continue;
            const rec = rawEntry as Record<string, unknown>;
            const item =
              rec.type === 'unsent-input' && rec.item && typeof rec.item === 'object'
                ? (rec.item as Record<string, unknown>)
                : rec;
            if (typeof item.clientId !== 'string' || !item.clientId) continue;
            if (acceptedReplayIds.has(item.clientId) || item.acceptedReplay === true) continue;
            const batchDispatch = item.orcaBatchDispatch;
            if (batchDispatch === 'preparing' || batchDispatch === 'unconfirmed') continue;
            const peerMeta =
              item.orcaPeerDelivery && typeof item.orcaPeerDelivery === 'object'
                ? (item.orcaPeerDelivery as Record<string, unknown>)
                : null;
            if (peerMeta?.steerState === 'uncertain') continue;
            ids.add(item.clientId);
            if (typeof peerMeta?.teamMessageId === 'string' && peerMeta.teamMessageId) {
              ids.add(peerMeta.teamMessageId);
            }
            if (Array.isArray(item.mergedDeliveryClientIds)) {
              for (const mid of item.mergedDeliveryClientIds) {
                if (typeof mid === 'string' && mid) ids.add(mid);
              }
            }
          }
        }
      }
    } catch {
    }
    cache.set(recipientSessionId, ids);
    return ids;
  }

  function settleDisconnectOrArchiveRow(
    row: Record<string, unknown>,
    opts: {
      excluded: Set<string>;
      confirmedQueued: Set<string>;
      plainQueuedCache: Map<string, Set<string>>;
      reasonCode: string;
      reasonMessage: string;
      bumpRevision: boolean;
      now: number;
    },
  ): OrcaTeamMessageRecord | null {
    const rowId = String(row.id);
    if (opts.excluded.has(rowId)) return null;
    const recipientSessionId = String(row.recipient_session_id);
    if (hasConfirmedSteerReceipt(recipientSessionId, rowId)) {
      promoteConfirmedSteerRow(row, opts.now);
      return null;
    }
    const inQueue =
      opts.confirmedQueued.has(rowId)
      || readPlainQueuedClientIdsFromSnapshot(recipientSessionId, opts.plainQueuedCache).has(rowId);
    const hasActiveUserRow = hasActiveUserMessageRow(recipientSessionId, rowId);
    if (inQueue && !hasActiveUserRow) {
      db.prepare(
        opts.bumpRevision
          ? `UPDATE orca_team_messages
             SET delivery_status = 'voided_disconnected', error_code = ?, error_message = ?,
                 revision = revision + 1, updated_at = ?
             WHERE id = ? AND delivery_status IN ('pending', 'queued')`
          : `UPDATE orca_team_messages
             SET delivery_status = 'voided_disconnected', error_code = ?, error_message = ?, updated_at = ?
             WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
      ).run(opts.reasonCode, opts.reasonMessage, opts.now, rowId);
      const updatedRow = selectMessageById.get(rowId) as Record<string, unknown>;
      return toMessageRecord(updatedRow);
    }
    db.prepare(
      opts.bumpRevision
        ? `UPDATE orca_team_messages
           SET delivery_status = 'uncertain', error_code = 'DELIVERY_UNKNOWN',
               error_message = 'Peer message delivery outcome unconfirmed at disconnect',
               revision = revision + 1, updated_at = ?
           WHERE id = ? AND delivery_status IN ('pending', 'queued')`
        : `UPDATE orca_team_messages
           SET delivery_status = 'uncertain', error_code = 'DELIVERY_UNKNOWN',
               error_message = 'Peer message delivery outcome unconfirmed at disconnect', updated_at = ?
           WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
    ).run(opts.now, rowId);
    return null;
  }

  function runImmediate(fn: () => OrcaPeerCollabTxResult): OrcaPeerCollabTxResult {
    try {
      return db.transaction(fn).immediate();
    } catch (error) {
      if (error instanceof RollbackResultError) return error.payload;
      throw error;
    }
  }

  if (args.action === 'listLinks') {
    const rows = args.memberSessionId
      ? (db
          .prepare(
            args.activeOnly
              ? `SELECT * FROM orca_team_links WHERE team_id = ? AND status = 'active' AND (member_a_session_id = ? OR member_b_session_id = ?) ORDER BY member_a_session_id, member_b_session_id`
              : `SELECT * FROM orca_team_links WHERE team_id = ? AND (member_a_session_id = ? OR member_b_session_id = ?) ORDER BY member_a_session_id, member_b_session_id`,
          )
          .all(args.teamId, args.memberSessionId, args.memberSessionId) as Record<string, unknown>[])
      : (db
          .prepare(
            args.activeOnly
              ? `SELECT * FROM orca_team_links WHERE team_id = ? AND status = 'active' ORDER BY member_a_session_id, member_b_session_id`
              : `SELECT * FROM orca_team_links WHERE team_id = ? ORDER BY member_a_session_id, member_b_session_id`,
          )
          .all(args.teamId) as Record<string, unknown>[]);
    return { ok: true, links: rows.map(toLinkRecord) };
  }

  if (args.action === 'getLink') {
    const pair = orderPair(args.memberASessionId, args.memberBSessionId);
    if (!pair) return { ok: true, link: null };
    const row = selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown> | undefined;
    return { ok: true, link: row ? toLinkRecord(row) : null };
  }

  if (args.action === 'setLinksBatch') {
    return runImmediate(() => {
      const updatedLinks: OrcaTeamLinkRecord[] = [];
      const voidedMessages: OrcaTeamMessageRecord[] = [];
      const seenPairs = new Set<string>();
      for (const change of args.changes) {
        const pair = orderPair(change.memberASessionId, change.memberBSessionId);
        if (!pair) {
          throw new RollbackResultError({
            ok: false,
            errorCode: 'INVALID_PAIR',
            message: 'Link endpoints must be two distinct session IDs',
          });
        }
        const pairKey = `${pair[0]}::${pair[1]}`;
        if (seenPairs.has(pairKey)) {
          throw new RollbackResultError({
            ok: false,
            errorCode: 'DUPLICATE_PAIR',
            message: 'Duplicate link pair in batch',
          });
        }
        seenPairs.add(pairKey);

        const existing = selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown> | undefined;
        const desiredStatus: OrcaTeamLinkStatus = change.action === 'connect' ? 'active' : 'disconnected';
        if (args.actor === 'lead' && existing && existing.decision_source === 'user') {
          if (existing.status !== desiredStatus) {
            throw new RollbackResultError({
              ok: false,
              errorCode: 'USER_DECISION_LOCKED',
              lockedPair: pair,
              message: 'User-configured link state cannot be overridden by Lead',
            });
          }
          updatedLinks.push(toLinkRecord(existing));
          continue;
        }

        if (!existing) {
          db.prepare(
            `INSERT INTO orca_team_links
              (id, team_id, member_a_session_id, member_b_session_id, status, decision_source, link_epoch, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          ).run(change.id, args.teamId, pair[0], pair[1], desiredStatus, args.actor, args.now, args.now);
          const inserted = selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown>;
          updatedLinks.push(toLinkRecord(inserted));
          continue;
        }

        const prevStatus = existing.status === 'disconnected' ? 'disconnected' : 'active';
        const nextDecisionSource: OrcaTeamLinkDecisionSource =
          args.actor === 'user' ? 'user' : (existing.decision_source === 'user' ? 'user' : 'lead');
        if (prevStatus === desiredStatus) {
          if (existing.decision_source !== nextDecisionSource) {
            db.prepare(
              `UPDATE orca_team_links SET decision_source = ?, updated_at = ? WHERE id = ?`,
            ).run(nextDecisionSource, args.now, String(existing.id));
          }
          const refreshed = selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown>;
          updatedLinks.push(toLinkRecord(refreshed));
          continue;
        }

        const nextEpoch = Number(existing.link_epoch) + 1;
        db.prepare(
          `UPDATE orca_team_links SET status = ?, decision_source = ?, link_epoch = ?, updated_at = ? WHERE id = ?`,
        ).run(desiredStatus, nextDecisionSource, nextEpoch, args.now, String(existing.id));
        const refreshed = selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown>;
        updatedLinks.push(toLinkRecord(refreshed));

        if (desiredStatus === 'disconnected') {
          const excluded = new Set(normalizeIdList(args.excludeMessageIds));
          const confirmedQueued = new Set(normalizeIdList(args.confirmedQueuedMessageIds));
          const plainQueuedCache = new Map<string, Set<string>>();
          const toVoid = db
            .prepare(
              `SELECT * FROM orca_team_messages
               WHERE team_id = ? AND channel_kind = 'peer'
                 AND ((sender_session_id = ? AND recipient_session_id = ?) OR (sender_session_id = ? AND recipient_session_id = ?))
                 AND delivery_status IN ('pending', 'queued')`,
            )
            .all(args.teamId, pair[0], pair[1], pair[1], pair[0]) as Record<string, unknown>[];
          for (const row of toVoid) {
            const voided = settleDisconnectOrArchiveRow(row, {
              excluded,
              confirmedQueued,
              plainQueuedCache,
              reasonCode: 'LINK_DISCONNECTED',
              reasonMessage: 'Peer link was disconnected',
              bumpRevision: false,
              now: args.now,
            });
            if (voided) voidedMessages.push(voided);
          }
        }
      }
      return { ok: true, links: updatedLinks, voidedMessages };
    });
  }

  if (args.action === 'reservePeerMessage') {
    return runImmediate(() => {
      const pair = orderPair(args.senderSessionId, args.recipientSessionId);
      if (!pair) {
        return { ok: false, errorCode: 'INVALID_PAIR', message: 'Sender and recipient must be distinct' };
      }
      const requestId = args.requestId.trim();
      if (!requestId) {
        return { ok: false, errorCode: 'INVALID_ARGS', message: 'requestId is required' };
      }
      const existing = selectMessageBySenderReq.get(args.teamId, args.senderSessionId, requestId) as
        | Record<string, unknown>
        | undefined;
      if (existing) {
        if (existing.channel_kind !== 'peer' || existing.recipient_session_id !== args.recipientSessionId) {
          return {
            ok: false,
            errorCode: 'REQUEST_ID_CONFLICT',
            existingMessage: toMessageRecord(existing),
            message: 'Request ID already used for a different recipient or channel',
          };
        }
        if (
          Number(existing.revision) === 1
          && existing.delivery_status !== 'merged'
          && String(existing.body) !== args.body
        ) {
          return {
            ok: false,
            errorCode: 'REQUEST_ID_CONFLICT',
            existingMessage: toMessageRecord(existing),
            message: 'Request ID already used with different content',
          };
        }
        const effective = resolveMergedTarget(existing);
        return {
          ok: true,
          deduplicated: true,
          message: toMessageRecord(existing),
          effectiveMessage: toMessageRecord(effective),
        };
      }

      const linkRow = selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown> | undefined;
      if (!linkRow || linkRow.status !== 'active') {
        return { ok: false, errorCode: 'LINK_NOT_ACTIVE', message: 'Active peer link is required' };
      }

      const replyToMessageIds = normalizeIdList(args.replyToMessageIds);
      for (const refId of replyToMessageIds) {
        const refRow = selectMessageById.get(refId) as Record<string, unknown> | undefined;
        if (
          !refRow
          || refRow.team_id !== args.teamId
          || refRow.channel_kind !== 'peer'
          || refRow.sender_session_id !== args.recipientSessionId
          || refRow.recipient_session_id !== args.senderSessionId
        ) {
          return {
            ok: false,
            errorCode: 'INVALID_REFERENCE',
            message: `Invalid reply reference ${refId}`,
          };
        }
      }

      const correctsMessageId =
        typeof args.correctsMessageId === 'string' && args.correctsMessageId.trim().length > 0
          ? args.correctsMessageId.trim()
          : undefined;
      if (correctsMessageId) {
        const refRow = selectMessageById.get(correctsMessageId) as Record<string, unknown> | undefined;
        if (
          !refRow
          || refRow.team_id !== args.teamId
          || refRow.channel_kind !== 'peer'
          || refRow.sender_session_id !== args.senderSessionId
          || refRow.recipient_session_id !== args.recipientSessionId
        ) {
          return {
            ok: false,
            errorCode: 'INVALID_REFERENCE',
            message: `Invalid correction reference ${correctsMessageId}`,
          };
        }
      }

      const referencesJson = encodeReferences({
        ...(replyToMessageIds.length ? { replyToMessageIds } : {}),
        ...(correctsMessageId ? { correctsMessageId } : {}),
      });
      const linkEpoch = Number(linkRow.link_epoch);
      db.prepare(
        `INSERT INTO orca_team_messages
          (id, team_id, sender_session_id, recipient_session_id, request_id, channel_kind, link_epoch,
           message_kind, expects_reply, references_json, assignment_id, body, delivery_mode,
           delivery_status, merged_into_message_id, error_code, error_message, void_notified_at,
           revision, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'peer', ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, NULL, 1, ?, ?)`,
      ).run(
        args.id,
        args.teamId,
        args.senderSessionId,
        args.recipientSessionId,
        requestId,
        linkEpoch,
        args.messageKind,
        args.expectsReply ? 1 : 0,
        referencesJson,
        args.assignmentId ?? null,
        args.body,
        args.deliveryMode,
        args.now,
        args.now,
      );
      const inserted = selectMessageById.get(args.id) as Record<string, unknown>;
      const record = toMessageRecord(inserted);
      return {
        ok: true,
        deduplicated: false,
        message: record,
        effectiveMessage: record,
        link: toLinkRecord(linkRow),
      };
    });
  }

  if (args.action === 'recordLeadReportAdoption') {
    return runImmediate(() => {
      const reportId = args.reportId.trim();
      if (!reportId || args.reporterSessionId === args.leadSessionId) {
        return { ok: false, errorCode: 'INVALID_ARGS', message: 'Valid reportId and distinct reporter/lead are required' };
      }
      const existing = selectMessageBySenderReq.get(args.teamId, args.reporterSessionId, reportId) as
        | Record<string, unknown>
        | undefined;
      if (existing) {
        if (existing.channel_kind !== 'lead_report' || existing.recipient_session_id !== args.leadSessionId) {
          return {
            ok: false,
            errorCode: 'REQUEST_ID_CONFLICT',
            existingMessage: toMessageRecord(existing),
            message: 'Report ID conflicts with an existing message record',
          };
        }
        return { ok: true, deduplicated: true, message: toMessageRecord(existing) };
      }

      const adoptedMessageIds = normalizeIdList(args.adoptedMessageIds);
      const correctsMessageId =
        typeof args.correctsMessageId === 'string' && args.correctsMessageId.trim().length > 0
          ? args.correctsMessageId.trim()
          : undefined;
      if (!adoptedMessageIds.length && !correctsMessageId) {
        return { ok: false, errorCode: 'INVALID_ARGS', message: 'Explicit adoptedMessageIds or correctsMessageId required' };
      }
      for (const adoptedId of adoptedMessageIds) {
        const refRow = selectMessageById.get(adoptedId) as Record<string, unknown> | undefined;
        if (
          !refRow
          || refRow.team_id !== args.teamId
          || (refRow.sender_session_id !== args.reporterSessionId && refRow.recipient_session_id !== args.reporterSessionId)
        ) {
          return {
            ok: false,
            errorCode: 'INVALID_REFERENCE',
            message: `Invalid adopted message reference ${adoptedId}`,
          };
        }
      }
      if (correctsMessageId) {
        const refRow = selectMessageById.get(correctsMessageId) as Record<string, unknown> | undefined;
        if (!refRow || refRow.team_id !== args.teamId || refRow.sender_session_id !== args.reporterSessionId) {
          return {
            ok: false,
            errorCode: 'INVALID_REFERENCE',
            message: `Invalid report correction reference ${correctsMessageId}`,
          };
        }
      }

      const referencesJson = encodeReferences({
        ...(adoptedMessageIds.length ? { adoptedMessageIds } : {}),
        ...(correctsMessageId ? { correctsMessageId } : {}),
      });
      db.prepare(
        `INSERT INTO orca_team_messages
          (id, team_id, sender_session_id, recipient_session_id, request_id, channel_kind, link_epoch,
           message_kind, expects_reply, references_json, assignment_id, body, delivery_mode,
           delivery_status, merged_into_message_id, error_code, error_message, void_notified_at,
           revision, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'lead_report', NULL, 'report', 0, ?, NULL, ?, 'queue', 'recorded', NULL, NULL, NULL, NULL, 1, ?, ?)`,
      ).run(
        args.id,
        args.teamId,
        args.reporterSessionId,
        args.leadSessionId,
        reportId,
        referencesJson,
        args.summary ?? '',
        args.now,
        args.now,
      );
      const inserted = selectMessageById.get(args.id) as Record<string, unknown>;
      return { ok: true, deduplicated: false, message: toMessageRecord(inserted) };
    });
  }

  if (args.action === 'finalizeDelivery') {
    return runImmediate(() => {
      const existing = selectMessageById.get(args.id) as Record<string, unknown> | undefined;
      if (!existing) {
        return { ok: false, errorCode: 'NOT_FOUND', message: 'Team message not found' };
      }
      const cur = String(existing.delivery_status) as OrcaTeamMessageDeliveryStatus;
      const canPromoteFromVoidedOrUncertain =
        args.allowFromVoidedOrUncertain === true
        && (args.nextStatus === 'accepted' || args.nextStatus === 'delivered')
        && (cur === 'uncertain' || cur === 'voided_disconnected');
      const allowed =
        (cur === 'pending' && ['queued', 'accepted', 'delivered', 'uncertain', 'rejected'].includes(args.nextStatus))
        || (cur === 'queued' && ['accepted', 'delivered', 'uncertain', 'rejected'].includes(args.nextStatus))
        || (cur === 'accepted' && args.nextStatus === 'delivered')
        || canPromoteFromVoidedOrUncertain;
      let didUpdate = false;
      if (allowed) {
        db.prepare(
          `UPDATE orca_team_messages
           SET delivery_status = ?, error_code = ?, error_message = ?, updated_at = ?
           WHERE id = ? AND delivery_status = ?`,
        ).run(
          args.nextStatus,
          args.errorCode ?? null,
          args.errorMessage ?? null,
          args.now,
          args.id,
          cur,
        );
        didUpdate = true;
      }
      const syncMergedIds =
        (args.nextStatus === 'accepted' || args.nextStatus === 'delivered')
        && (didUpdate || cur === 'accepted' || cur === 'delivered')
          ? normalizeIdList(args.mergedMessageIds).filter((id) => id !== args.id)
          : [];
      for (const absorbedId of syncMergedIds) {
        const res = db
          .prepare(
            `UPDATE orca_team_messages
             SET delivery_status = 'merged', merged_into_message_id = ?, error_code = NULL, error_message = NULL,
                 revision = revision + 1, updated_at = ?
             WHERE id = ? AND team_id = ? AND channel_kind = 'peer'
               AND sender_session_id = ? AND recipient_session_id = ?
               AND delivery_status IN ('pending', 'queued', 'voided_disconnected')`,
          )
          .run(
            args.id,
            args.now,
            absorbedId,
            String(existing.team_id),
            String(existing.sender_session_id),
            String(existing.recipient_session_id),
          );
        if (res.changes > 0) {
          db.prepare(
            `UPDATE orca_team_messages SET merged_into_message_id = ?, updated_at = ? WHERE merged_into_message_id = ?`,
          ).run(args.id, args.now, absorbedId);
          didUpdate = true;
        }
      }
      const updated = selectMessageById.get(args.id) as Record<string, unknown>;
      return { ok: true, updated: didUpdate, message: toMessageRecord(updated) };
    });
  }

  if (args.action === 'claimForDequeue') {
    return runImmediate(() => {
      const row = selectMessageById.get(args.messageId) as Record<string, unknown> | undefined;
      if (!row) {
        return { ok: false, errorCode: 'NOT_FOUND', action: 'discard', message: 'Peer message not found' };
      }
      if (args.teamId && row.team_id !== args.teamId) {
        return { ok: false, errorCode: 'TEAM_MISMATCH', action: 'discard', message: 'Team mismatch', record: toMessageRecord(row) };
      }
      if (row.channel_kind !== 'peer') {
        return { ok: false, errorCode: 'INVALID_CHANNEL', action: 'discard', message: 'Not a peer message', record: toMessageRecord(row) };
      }
      const status = String(row.delivery_status) as OrcaTeamMessageDeliveryStatus;
      if (status === 'voided_disconnected') {
        return { ok: false, errorCode: 'LINK_DISCONNECTED', action: 'discard', message: 'Message voided after disconnect', record: toMessageRecord(row) };
      }
      if (status === 'cancelled') {
        return { ok: false, errorCode: 'CANCELLED', action: 'discard', message: 'Message was cancelled', record: toMessageRecord(row) };
      }
      if (status === 'merged') {
        return { ok: false, errorCode: 'MERGED', action: 'discard', message: 'Message was merged into another message', record: toMessageRecord(row) };
      }
      if (status === 'accepted' || status === 'delivered') {
        return { ok: false, errorCode: 'ALREADY_DELIVERED', action: 'discard', message: 'Message already handed off', record: toMessageRecord(row) };
      }
      if (status !== 'pending' && status !== 'queued') {
        return { ok: false, errorCode: 'NOT_ELIGIBLE', action: 'discard', message: `Message in status ${status} cannot be dequeued`, record: toMessageRecord(row) };
      }
      if (hasConfirmedSteerReceipt(String(row.recipient_session_id), args.messageId)) {
        const promoted = promoteConfirmedSteerRow(row, args.now);
        return {
          ok: false,
          errorCode: 'ALREADY_DELIVERED',
          action: 'discard',
          message: 'Message already handed off',
          record: toMessageRecord(promoted),
        };
      }

      const pair = orderPair(String(row.sender_session_id), String(row.recipient_session_id));
      const linkRow = pair
        ? (selectLinkByPair.get(String(row.team_id), pair[0], pair[1]) as Record<string, unknown> | undefined)
        : undefined;
      const activeEpoch = linkRow && linkRow.status === 'active' ? Number(linkRow.link_epoch) : null;
      const rowEpoch = row.link_epoch === null ? null : Number(row.link_epoch);
      if (
        activeEpoch === null
        || rowEpoch !== activeEpoch
        || (args.expectedLinkEpoch !== undefined && args.expectedLinkEpoch !== activeEpoch)
      ) {
        db.prepare(
          `UPDATE orca_team_messages
           SET delivery_status = 'voided_disconnected', error_code = 'LINK_EPOCH_MISMATCH',
               error_message = 'Peer link inactive or epoch changed before dequeue',
               revision = revision + 1, updated_at = ?
           WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
        ).run(args.now, args.messageId);
        const voided = selectMessageById.get(args.messageId) as Record<string, unknown>;
        return {
          ok: false,
          errorCode: 'LINK_EPOCH_MISMATCH',
          action: 'discard',
          message: 'Peer link inactive or epoch mismatched',
          record: toMessageRecord(voided),
        };
      }

      const dbMerged = db
        .prepare(`SELECT * FROM orca_team_messages WHERE merged_into_message_id = ?`)
        .all(args.messageId) as Record<string, unknown>[];
      const constituentIds = new Set<string>(dbMerged.map((r) => String(r.id)));
      for (const extraId of normalizeIdList(args.mergedMessageIds)) {
        if (extraId !== args.messageId) constituentIds.add(extraId);
      }
      const unmergedRows: Record<string, unknown>[] = [];
      for (const constituentId of constituentIds) {
        const cRow = selectMessageById.get(constituentId) as Record<string, unknown> | undefined;
        if (
          !cRow
          || cRow.team_id !== row.team_id
          || cRow.channel_kind !== 'peer'
          || cRow.sender_session_id !== row.sender_session_id
          || cRow.recipient_session_id !== row.recipient_session_id
          || Number(cRow.link_epoch) !== activeEpoch
        ) {
          return {
            ok: false,
            errorCode: 'LINK_EPOCH_MISMATCH',
            action: 'discard',
            message: `Constituent peer message ${constituentId} failed link epoch check`,
            record: toMessageRecord(row),
          };
        }
        const alreadyMergedIntoSurvivor =
          cRow.delivery_status === 'merged' && cRow.merged_into_message_id === args.messageId;
        if (!alreadyMergedIntoSurvivor) {
          if (cRow.delivery_status !== 'queued' && cRow.delivery_status !== 'pending') {
            return {
              ok: false,
              errorCode: 'MERGE_STATE_CONFLICT',
              action: 'discard',
              message: `Constituent peer message ${constituentId} is in status ${String(cRow.delivery_status)}`,
              record: toMessageRecord(row),
            };
          }
          unmergedRows.push(cRow);
        }
      }
      if (unmergedRows.length > 0) {
        const baselineExpectsReply = Number(row.expects_reply);
        const baselineAssignmentId = typeof row.assignment_id === 'string' ? row.assignment_id.trim() : '';
        const rowsToCheck = [row, ...unmergedRows];
        for (const r of rowsToCheck) {
          const rowAssignmentId = typeof r.assignment_id === 'string' ? r.assignment_id.trim() : '';
          if (rowAssignmentId !== baselineAssignmentId) {
            return {
              ok: false,
              errorCode: 'INDEPENDENT_ASSIGNMENT',
              action: 'discard',
              message: 'Messages from different assignments cannot be merged',
              record: toMessageRecord(row),
            };
          }
          const refs = parseReferences(r.references_json);
          if (
            r.message_kind === 'reply'
            || r.message_kind === 'correction'
            || Boolean(refs?.replyToMessageIds?.length)
            || Boolean(refs?.correctsMessageId)
          ) {
            return {
              ok: false,
              errorCode: 'SPECIAL_MESSAGE_KIND',
              action: 'discard',
              message: 'Replies and corrections cannot be merged',
              record: toMessageRecord(row),
            };
          }
          if (Number(r.expects_reply) !== baselineExpectsReply) {
            return {
              ok: false,
              errorCode: 'EXPECTS_REPLY_MISMATCH',
              action: 'discard',
              message: 'Merged messages must agree on expectsReply',
              record: toMessageRecord(row),
            };
          }
        }
        const trimmedMergedBody = typeof args.mergedBody === 'string' ? args.mergedBody.trim() : '';
        if (trimmedMergedBody.length > 0) {
          db.prepare(
            `UPDATE orca_team_messages SET body = ?, revision = revision + 1, updated_at = ? WHERE id = ?`,
          ).run(trimmedMergedBody, args.now, args.messageId);
        }
        for (const cRow of unmergedRows) {
          const constituentId = String(cRow.id);
          db.prepare(
            `UPDATE orca_team_messages
             SET delivery_status = 'merged', merged_into_message_id = ?, revision = revision + 1, updated_at = ?
             WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
          ).run(args.messageId, args.now, constituentId);
          db.prepare(
            `UPDATE orca_team_messages SET merged_into_message_id = ?, updated_at = ? WHERE merged_into_message_id = ?`,
          ).run(args.messageId, args.now, constituentId);
        }
      }

      if (args.markAccepted !== false) {
        db.prepare(
          `UPDATE orca_team_messages
           SET delivery_status = 'accepted', updated_at = ?
           WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
        ).run(args.now, args.messageId);
      }
      const claimed = selectMessageById.get(args.messageId) as Record<string, unknown>;
      return {
        ok: true,
        action: 'allow',
        message: toMessageRecord(claimed),
        link: toLinkRecord(linkRow!),
      };
    });
  }

  if (args.action === 'inspectPeerQueueItems') {
    return runImmediate(() => {
      const ids = normalizeIdList(args.messageIds);
      const items: Array<{
        id: string;
        state: 'actionable' | 'voided' | 'settled' | 'uncertain' | 'missing';
        message: OrcaTeamMessageRecord | null;
        activeLinkEpoch: number | null;
      }> = [];
      for (const id of ids) {
        const row = selectMessageById.get(id) as Record<string, unknown> | undefined;
        if (!row) {
          items.push({ id, state: 'missing', message: null, activeLinkEpoch: null });
          continue;
        }
        const pair = orderPair(String(row.sender_session_id), String(row.recipient_session_id));
        const linkRow = pair
          ? (selectLinkByPair.get(String(row.team_id), pair[0], pair[1]) as Record<string, unknown> | undefined)
          : undefined;
        const activeEpoch = linkRow && linkRow.status === 'active' ? Number(linkRow.link_epoch) : null;
        const status = String(row.delivery_status) as OrcaTeamMessageDeliveryStatus;
        if (status === 'voided_disconnected') {
          items.push({ id, state: 'voided', message: toMessageRecord(row), activeLinkEpoch: activeEpoch });
          continue;
        }
        if (status === 'uncertain') {
          items.push({ id, state: 'uncertain', message: toMessageRecord(row), activeLinkEpoch: activeEpoch });
          continue;
        }
        if (status !== 'pending' && status !== 'queued') {
          items.push({ id, state: 'settled', message: toMessageRecord(row), activeLinkEpoch: activeEpoch });
          continue;
        }
        if (hasConfirmedSteerReceipt(String(row.recipient_session_id), id)) {
          const promoted = promoteConfirmedSteerRow(row, args.now);
          items.push({ id, state: 'settled', message: toMessageRecord(promoted), activeLinkEpoch: activeEpoch });
          continue;
        }
        const rowEpoch = row.link_epoch === null ? null : Number(row.link_epoch);
        const dbMerged = db
          .prepare(`SELECT link_epoch FROM orca_team_messages WHERE merged_into_message_id = ?`)
          .all(id) as Array<{ link_epoch: number | null }>;
        const allMatch =
          activeEpoch !== null
          && rowEpoch === activeEpoch
          && dbMerged.every((m) => m.link_epoch === activeEpoch);
        if (allMatch) {
          items.push({ id, state: 'actionable', message: toMessageRecord(row), activeLinkEpoch: activeEpoch });
          continue;
        }
        if (args.voidStale) {
          db.prepare(
            `UPDATE orca_team_messages
             SET delivery_status = 'voided_disconnected', error_code = 'LINK_EPOCH_MISMATCH',
                 error_message = 'Peer link inactive or epoch changed during restore',
                 revision = revision + 1, updated_at = ?
             WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
          ).run(args.now, id);
          const voided = selectMessageById.get(id) as Record<string, unknown>;
          items.push({ id, state: 'voided', message: toMessageRecord(voided), activeLinkEpoch: activeEpoch });
        } else {
          items.push({ id, state: 'voided', message: toMessageRecord(row), activeLinkEpoch: activeEpoch });
        }
      }
      return { ok: true, items };
    });
  }

  if (args.action === 'editMessage') {
    return runImmediate(() => {
      const body = args.body.trim();
      if (!body) return { ok: false, errorCode: 'EMPTY_MESSAGE', message: 'Edited body cannot be empty' };
      const row = selectMessageById.get(args.messageId) as Record<string, unknown> | undefined;
      if (!row || row.team_id !== args.teamId || row.channel_kind !== 'peer') {
        return { ok: false, errorCode: 'NOT_FOUND', message: 'Peer message not found' };
      }
      if (row.sender_session_id !== args.callerSessionId) {
        return { ok: false, errorCode: 'NOT_AUTHORIZED', message: 'Only original sender can edit this message' };
      }
      const status = String(row.delivery_status) as OrcaTeamMessageDeliveryStatus;
      if (status === 'accepted' || status === 'delivered') {
        return { ok: false, errorCode: 'ALREADY_DELIVERED', message: 'Message has already been handed off', record: toMessageRecord(row) };
      }
      if (status === 'uncertain') {
        return { ok: false, errorCode: 'UNCERTAIN_LOCKED', message: 'Uncertain delivery cannot be edited', record: toMessageRecord(row) };
      }
      if (status !== 'queued') {
        return { ok: false, errorCode: 'NOT_QUEUED', message: `Message in status ${status} cannot be edited`, record: toMessageRecord(row) };
      }
      if (args.expectedRevision !== undefined && Number(row.revision) !== args.expectedRevision) {
        return { ok: false, errorCode: 'REVISION_CONFLICT', message: 'Message revision changed concurrently', record: toMessageRecord(row) };
      }
      const pair = orderPair(String(row.sender_session_id), String(row.recipient_session_id));
      const linkRow = pair
        ? (selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown> | undefined)
        : undefined;
      if (!linkRow || linkRow.status !== 'active' || Number(linkRow.link_epoch) !== Number(row.link_epoch)) {
        return { ok: false, errorCode: 'LINK_DISCONNECTED', message: 'Peer link is no longer active at message epoch', record: toMessageRecord(row) };
      }
      const changed = db
        .prepare(
          `UPDATE orca_team_messages
           SET body = ?, revision = revision + 1, updated_at = ?
           WHERE id = ? AND delivery_status = 'queued' AND revision = ?`,
        )
        .run(body, args.now, args.messageId, Number(row.revision));
      if (changed.changes !== 1) {
        return { ok: false, errorCode: 'REVISION_CONFLICT', message: 'Concurrent message mutation prevented edit' };
      }
      const updated = selectMessageById.get(args.messageId) as Record<string, unknown>;
      return { ok: true, message: toMessageRecord(updated) };
    });
  }

  if (args.action === 'cancelMessage') {
    return runImmediate(() => {
      const row = selectMessageById.get(args.messageId) as Record<string, unknown> | undefined;
      if (!row || row.team_id !== args.teamId || row.channel_kind !== 'peer') {
        return { ok: false, errorCode: 'NOT_FOUND', message: 'Peer message not found' };
      }
      if (row.sender_session_id !== args.callerSessionId) {
        return { ok: false, errorCode: 'NOT_AUTHORIZED', message: 'Only original sender can cancel this message' };
      }
      const status = String(row.delivery_status) as OrcaTeamMessageDeliveryStatus;
      if (status === 'accepted' || status === 'delivered') {
        return { ok: false, errorCode: 'ALREADY_DELIVERED', message: 'Message has already been handed off', record: toMessageRecord(row) };
      }
      if (status === 'uncertain') {
        return { ok: false, errorCode: 'UNCERTAIN_LOCKED', message: 'Uncertain delivery cannot be cancelled', record: toMessageRecord(row) };
      }
      if (status !== 'queued') {
        return { ok: false, errorCode: 'NOT_QUEUED', message: `Message in status ${status} cannot be cancelled`, record: toMessageRecord(row) };
      }
      const changed = db
        .prepare(
          `UPDATE orca_team_messages
           SET delivery_status = 'cancelled', updated_at = ?
           WHERE id = ? AND delivery_status = 'queued'`,
        )
        .run(args.now, args.messageId);
      if (changed.changes !== 1) {
        return { ok: false, errorCode: 'REVISION_CONFLICT', message: 'Concurrent mutation prevented cancel' };
      }
      const updated = selectMessageById.get(args.messageId) as Record<string, unknown>;
      return { ok: true, message: toMessageRecord(updated) };
    });
  }

  if (args.action === 'mergeMessages') {
    return runImmediate(() => {
      const mergedBody = args.mergedBody.trim();
      if (!mergedBody) return { ok: false, errorCode: 'EMPTY_MESSAGE', message: 'Merged body cannot be empty' };
      const absorbedIds = normalizeIdList(args.absorbedMessageIds).filter((id) => id !== args.survivorMessageId);
      if (absorbedIds.length === 0) {
        return { ok: false, errorCode: 'TOO_FEW_ITEMS', message: 'At least two messages are required for merge' };
      }
      const survivor = selectMessageById.get(args.survivorMessageId) as Record<string, unknown> | undefined;
      if (!survivor || survivor.team_id !== args.teamId || survivor.channel_kind !== 'peer') {
        return { ok: false, errorCode: 'NOT_FOUND', message: 'Survivor message not found' };
      }
      if (survivor.sender_session_id !== args.callerSessionId) {
        return { ok: false, errorCode: 'NOT_AUTHORIZED', message: 'Only original sender can merge messages' };
      }
      if (survivor.delivery_status !== 'queued' && !(args.allowAlreadyMerged && survivor.delivery_status === 'pending')) {
        return { ok: false, errorCode: 'NOT_QUEUED', message: 'Survivor message is not queued', record: toMessageRecord(survivor) };
      }

      const pair = orderPair(String(survivor.sender_session_id), String(survivor.recipient_session_id));
      const linkRow = pair
        ? (selectLinkByPair.get(args.teamId, pair[0], pair[1]) as Record<string, unknown> | undefined)
        : undefined;
      if (!linkRow || linkRow.status !== 'active') {
        return { ok: false, errorCode: 'LINK_DISCONNECTED', message: 'Peer link is not active' };
      }
      const activeEpoch = Number(linkRow.link_epoch);

      const allRows: Record<string, unknown>[] = [survivor];
      for (const absorbedId of absorbedIds) {
        const aRow = selectMessageById.get(absorbedId) as Record<string, unknown> | undefined;
        if (!aRow || aRow.team_id !== args.teamId || aRow.channel_kind !== 'peer') {
          return { ok: false, errorCode: 'NOT_FOUND', message: `Message ${absorbedId} not found` };
        }
        allRows.push(aRow);
      }

      const baselineExpectsReply = Number(survivor.expects_reply);
      const baselineAssignmentId = typeof survivor.assignment_id === 'string' ? survivor.assignment_id.trim() : '';
      for (let i = 0; i < allRows.length; i += 1) {
        const r = allRows[i]!;
        if (r.sender_session_id !== args.callerSessionId || r.recipient_session_id !== survivor.recipient_session_id) {
          return { ok: false, errorCode: 'SENDER_MISMATCH', message: 'All merged messages must share sender and recipient' };
        }
        if (Number(r.link_epoch) !== activeEpoch) {
          return { ok: false, errorCode: 'LINK_EPOCH_MISMATCH', message: 'All merged messages must match current active link epoch' };
        }
        const rowAssignmentId = typeof r.assignment_id === 'string' ? r.assignment_id.trim() : '';
        if (rowAssignmentId !== baselineAssignmentId) {
          return { ok: false, errorCode: 'INDEPENDENT_ASSIGNMENT', message: 'Messages from different assignments cannot be merged' };
        }
        const refs = parseReferences(r.references_json);
        if (
          r.message_kind === 'reply'
          || r.message_kind === 'correction'
          || Boolean(refs?.replyToMessageIds?.length)
          || Boolean(refs?.correctsMessageId)
        ) {
          return { ok: false, errorCode: 'SPECIAL_MESSAGE_KIND', message: 'Replies and corrections cannot be merged' };
        }
        if (Number(r.expects_reply) !== baselineExpectsReply) {
          return { ok: false, errorCode: 'EXPECTS_REPLY_MISMATCH', message: 'Merged messages must agree on expectsReply' };
        }
        if (i > 0) {
          const okAbsorbed =
            r.delivery_status === 'queued'
            || (args.allowAlreadyMerged && r.delivery_status === 'pending')
            || (args.allowAlreadyMerged && r.delivery_status === 'merged' && r.merged_into_message_id === args.survivorMessageId);
          if (!okAbsorbed) {
            return { ok: false, errorCode: 'NOT_QUEUED', message: `Absorbed message ${String(r.id)} is not queued` };
          }
        }
      }

      db.prepare(
        `UPDATE orca_team_messages SET body = ?, revision = revision + 1, updated_at = ? WHERE id = ?`,
      ).run(mergedBody, args.now, args.survivorMessageId);

      const updatedAbsorbed: OrcaTeamMessageRecord[] = [];
      for (const absorbedId of absorbedIds) {
        db.prepare(
          `UPDATE orca_team_messages
           SET delivery_status = 'merged', merged_into_message_id = ?, revision = revision + 1, updated_at = ?
           WHERE id = ?`,
        ).run(args.survivorMessageId, args.now, absorbedId);
        db.prepare(
          `UPDATE orca_team_messages SET merged_into_message_id = ?, updated_at = ? WHERE merged_into_message_id = ?`,
        ).run(args.survivorMessageId, args.now, absorbedId);
        const refreshed = selectMessageById.get(absorbedId) as Record<string, unknown>;
        updatedAbsorbed.push(toMessageRecord(refreshed));
      }
      const updatedSurvivor = selectMessageById.get(args.survivorMessageId) as Record<string, unknown>;
      return {
        ok: true,
        survivor: toMessageRecord(updatedSurvivor),
        absorbed: updatedAbsorbed,
      };
    });
  }

  if (args.action === 'markVoidNotified') {
    return runImmediate(() => {
      const ids = normalizeIdList(args.messageIds);
      const claimedIds: string[] = [];
      const claimedMessages: OrcaTeamMessageRecord[] = [];
      for (const id of ids) {
        const res = db
          .prepare(
            `UPDATE orca_team_messages
             SET void_notified_at = ?, updated_at = ?
             WHERE id = ? AND delivery_status = 'voided_disconnected' AND void_notified_at IS NULL`,
          )
          .run(args.now, args.now, id);
        if (res.changes === 1) {
          claimedIds.push(id);
          const row = selectMessageById.get(id) as Record<string, unknown>;
          claimedMessages.push(toMessageRecord(row));
        }
      }
      return { ok: true, claimedIds, claimedMessages };
    });
  }

  if (args.action === 'listPendingVoidNotices') {
    const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(Math.floor(args.limit), 500) : 200;
    const cursor = args.afterCursor;
    let rows: Record<string, unknown>[];
    if (args.teamId && cursor) {
      rows = db
        .prepare(
          `SELECT * FROM orca_team_messages
           WHERE team_id = ? AND channel_kind = 'peer'
             AND delivery_status = 'voided_disconnected' AND void_notified_at IS NULL
             AND (created_at > ? OR (created_at = ? AND id > ?))
           ORDER BY created_at ASC, id ASC LIMIT ?`,
        )
        .all(args.teamId, cursor.createdAt, cursor.createdAt, cursor.id, limit) as Record<string, unknown>[];
    } else if (args.teamId) {
      rows = db
        .prepare(
          `SELECT * FROM orca_team_messages
           WHERE team_id = ? AND channel_kind = 'peer'
             AND delivery_status = 'voided_disconnected' AND void_notified_at IS NULL
           ORDER BY created_at ASC, id ASC LIMIT ?`,
        )
        .all(args.teamId, limit) as Record<string, unknown>[];
    } else if (cursor) {
      rows = db
        .prepare(
          `SELECT * FROM orca_team_messages
           WHERE channel_kind = 'peer'
             AND delivery_status = 'voided_disconnected' AND void_notified_at IS NULL
             AND (created_at > ? OR (created_at = ? AND id > ?))
           ORDER BY created_at ASC, id ASC LIMIT ?`,
        )
        .all(cursor.createdAt, cursor.createdAt, cursor.id, limit) as Record<string, unknown>[];
    } else {
      rows = db
        .prepare(
          `SELECT * FROM orca_team_messages
           WHERE channel_kind = 'peer'
             AND delivery_status = 'voided_disconnected' AND void_notified_at IS NULL
           ORDER BY created_at ASC, id ASC LIMIT ?`,
        )
        .all(limit) as Record<string, unknown>[];
    }
    return { ok: true, messages: rows.map(toMessageRecord) };
  }

  if (args.action === 'voidPendingForMember') {
    return runImmediate(() => {
      const excluded = new Set(normalizeIdList(args.excludeMessageIds));
      const confirmedQueued = new Set(normalizeIdList(args.confirmedQueuedMessageIds));
      const plainQueuedCache = new Map<string, Set<string>>();
      db.prepare(
        `UPDATE orca_team_links
         SET status = 'disconnected', link_epoch = link_epoch + 1, updated_at = ?
         WHERE team_id = ? AND status = 'active' AND (member_a_session_id = ? OR member_b_session_id = ?)`,
      ).run(args.now, args.teamId, args.memberSessionId, args.memberSessionId);
      const pendingRows = db
        .prepare(
          `SELECT * FROM orca_team_messages
           WHERE team_id = ? AND channel_kind = 'peer'
             AND (sender_session_id = ? OR recipient_session_id = ?)
             AND delivery_status IN ('pending', 'queued')`,
        )
        .all(args.teamId, args.memberSessionId, args.memberSessionId) as Record<string, unknown>[];
      const voidedMessages: OrcaTeamMessageRecord[] = [];
      for (const row of pendingRows) {
        const voided = settleDisconnectOrArchiveRow(row, {
          excluded,
          confirmedQueued,
          plainQueuedCache,
          reasonCode: args.reasonCode,
          reasonMessage: args.reasonMessage,
          bumpRevision: true,
          now: args.now,
        });
        if (voided) voidedMessages.push(voided);
      }
      return { ok: true, voidedMessages };
    });
  }

  if (args.action === 'voidIfLinkStale') {
    return runImmediate(() => {
      const row = selectMessageById.get(args.messageId) as Record<string, unknown> | undefined;
      if (!row || row.channel_kind !== 'peer') return { ok: true, message: null };
      const status = String(row.delivery_status);
      if (status !== 'pending' && status !== 'queued') return { ok: true, message: null };
      const recipientSessionId = String(row.recipient_session_id);
      if (hasConfirmedSteerReceipt(recipientSessionId, args.messageId)) {
        promoteConfirmedSteerRow(row, args.now);
        return { ok: true, message: null };
      }
      const pair = orderPair(String(row.sender_session_id), recipientSessionId);
      if (!pair) return { ok: true, message: null };
      const link = selectLinkByPair.get(String(row.team_id), pair[0], pair[1]) as Record<string, unknown> | undefined;
      if (link && link.status === 'active' && Number(link.link_epoch) === Number(row.link_epoch)) {
        return { ok: true, message: null };
      }
      db.prepare(
        `UPDATE orca_team_messages
         SET delivery_status = 'voided_disconnected', error_code = 'LINK_DISCONNECTED',
             error_message = 'Peer link was disconnected', updated_at = ?
         WHERE id = ? AND delivery_status IN ('pending', 'queued')`,
      ).run(args.now, args.messageId);
      const updated = selectMessageById.get(args.messageId) as Record<string, unknown> | undefined;
      return { ok: true, message: updated ? toMessageRecord(updated) : null };
    });
  }

  if (args.action === 'listMessages') {
    const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(Math.floor(args.limit), 500) : 200;
    const summaryMaxChars =
      typeof args.summaryMaxChars === 'number' && args.summaryMaxChars > 0
        ? Math.min(Math.floor(args.summaryMaxChars), 2000)
        : null;
    const bodySelect = summaryMaxChars
      ? `CASE WHEN delivery_status IN ('cancelled', 'merged', 'voided_disconnected') THEN '' ELSE substr(body, 1, ${summaryMaxChars * 2 + 16}) END AS body`
      : `CASE WHEN delivery_status IN ('cancelled', 'merged', 'voided_disconnected') THEN '' ELSE body END AS body`;
    const cols =
      `id, team_id, sender_session_id, recipient_session_id, request_id, channel_kind, ` +
      `link_epoch, message_kind, expects_reply, references_json, assignment_id, ${bodySelect}, ` +
      `delivery_mode, delivery_status, merged_into_message_id, error_code, error_message, ` +
      `void_notified_at, revision, created_at, updated_at`;
    let rows: Record<string, unknown>[];
    if (args.callerRole === 'lead') {
      rows = args.channelKind
        ? (db
            .prepare(
              `SELECT ${cols} FROM orca_team_messages WHERE team_id = ? AND channel_kind = ? ORDER BY created_at ASC, rowid ASC LIMIT ?`,
            )
            .all(args.teamId, args.channelKind, limit) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT ${cols} FROM orca_team_messages WHERE team_id = ? ORDER BY created_at ASC, rowid ASC LIMIT ?`,
            )
            .all(args.teamId, limit) as Record<string, unknown>[]);
    } else {
      rows = args.channelKind
        ? (db
            .prepare(
              `SELECT ${cols} FROM orca_team_messages
               WHERE team_id = ? AND channel_kind = ? AND (sender_session_id = ? OR recipient_session_id = ?)
               ORDER BY created_at ASC, rowid ASC LIMIT ?`,
            )
            .all(args.teamId, args.channelKind, args.callerSessionId, args.callerSessionId, limit) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT ${cols} FROM orca_team_messages
               WHERE team_id = ? AND (sender_session_id = ? OR recipient_session_id = ?)
               ORDER BY created_at ASC, rowid ASC LIMIT ?`,
            )
            .all(args.teamId, args.callerSessionId, args.callerSessionId, limit) as Record<string, unknown>[]);
    }
    const messages = rows.map((row) => {
      const rec = toMessageRecord(row);
      if (summaryMaxChars && rec.body.length > 0) {
        return { ...rec, body: formatBoundedSummaryText(rec.body, summaryMaxChars) };
      }
      return rec;
    });
    return { ok: true, messages };
  }

  if (args.action === 'recordReviewNoticeReceipt') {
    return runImmediate(() => {
      if (!VALID_REVIEW_RECEIPT_STATES.has(args.state)) {
        return { ok: false, errorCode: 'INVALID_RECEIPT_STATE', message: 'Unsupported review notice receipt state' };
      }
      const row = selectMessageById.get(args.reportMessageId) as Record<string, unknown> | undefined;
      if (!row || row.team_id !== args.teamId || row.channel_kind !== 'lead_report') {
        return { ok: false, errorCode: 'NOT_FOUND', message: 'Lead report record not found' };
      }
      const correctionId = args.correctionId.trim();
      const clientId = args.clientId.trim();
      const targetSessionId = args.targetSessionId.trim();
      if (!correctionId || !clientId || !targetSessionId) {
        return { ok: false, errorCode: 'INVALID_ARGUMENT', message: 'Missing review notice receipt identifiers' };
      }
      const refs = parseReferences(row.references_json) ?? {};
      const nextReviewNotices: Record<string, OrcaReviewNoticePairReceipts> = {
        ...(refs.reviewNotices ?? {}),
      };
      const prevPair = nextReviewNotices[correctionId] ?? {};
      const prev = prevPair[args.recipient];
      if (prev?.state === 'accepted') {
        return { ok: true, updated: false, message: toMessageRecord(row) };
      }
      if (
        prev?.state === 'unknown'
        && (args.state === 'rejected' || args.state === 'skipped_inactive')
      ) {
        return { ok: true, updated: false, message: toMessageRecord(row) };
      }
      const errorCode =
        typeof args.errorCode === 'string' && args.errorCode.trim().length > 0
          ? args.errorCode.trim()
          : undefined;
      const nextEntry: OrcaReviewNoticeStoredReceipt = {
        clientId,
        targetSessionId,
        state: args.state,
        ...(errorCode ? { errorCode } : {}),
        updatedAt: args.now,
      };
      nextReviewNotices[correctionId] = {
        ...prevPair,
        [args.recipient]: nextEntry,
      };
      const encoded = encodeReferences({
        ...refs,
        reviewNotices: nextReviewNotices,
      });
      db.prepare(
        `UPDATE orca_team_messages SET references_json = ?, updated_at = ? WHERE id = ?`,
      ).run(encoded, args.now, args.reportMessageId);
      const updated = selectMessageById.get(args.reportMessageId) as Record<string, unknown>;
      return { ok: true, updated: true, message: toMessageRecord(updated) };
    });
  }

  if (args.action === 'getMessageById') {
    const row = selectMessageById.get(args.messageId) as Record<string, unknown> | undefined;
    if (!row || row.team_id !== args.teamId) {
      return { ok: true, message: null };
    }
    if (
      args.callerRole !== 'lead'
      && row.sender_session_id !== args.callerSessionId
      && row.recipient_session_id !== args.callerSessionId
    ) {
      return { ok: false, errorCode: 'NOT_AUTHORIZED', message: 'Caller is not a participant in this message' };
    }
    return { ok: true, message: toMessageRecord(row) };
  }

  if (args.action === 'getLeadReportByReportId') {
    const row = db
      .prepare(
        `SELECT * FROM orca_team_messages WHERE team_id = ? AND channel_kind = 'lead_report' AND request_id = ? LIMIT 1`,
      )
      .get(args.teamId, args.reportId) as Record<string, unknown> | undefined;
    if (!row) {
      return { ok: true, message: null, adoptedMessages: [], correctionsByAdoptedId: {} };
    }
    const report = toMessageRecord(row);
    const adoptedMessages: OrcaTeamMessageRecord[] = [];
    const adoptedSet = new Set<string>(report.adoptedMessageIds);
    for (const adoptedId of report.adoptedMessageIds) {
      const aRow = selectMessageById.get(adoptedId) as Record<string, unknown> | undefined;
      if (aRow && aRow.team_id === args.teamId) {
        adoptedMessages.push(toMessageRecord(aRow));
      }
    }
    const correctionsByAdoptedId: Record<string, OrcaTeamMessageRecord[]> = {};
    if (adoptedSet.size > 0) {
      const teamRefRows = db
        .prepare(
          `SELECT * FROM orca_team_messages WHERE team_id = ? AND references_json IS NOT NULL ORDER BY created_at ASC, rowid ASC`,
        )
        .all(args.teamId) as Record<string, unknown>[];
      for (const candidateRow of teamRefRows) {
        const rec = toMessageRecord(candidateRow);
        if (rec.correctsMessageId && adoptedSet.has(rec.correctsMessageId)) {
          const list = correctionsByAdoptedId[rec.correctsMessageId] ?? [];
          list.push(rec);
          correctionsByAdoptedId[rec.correctsMessageId] = list;
        }
      }
    }
    return {
      ok: true,
      message: report,
      adoptedMessages,
      correctionsByAdoptedId,
    };
  }

  if (args.action === 'getMessagesByIds') {
    const ids = normalizeIdList(args.messageIds);
    if (ids.length === 0) {
      return { ok: true, messages: [] };
    }
    const bodyColumn = args.includeBody === true ? 'body' : "'' AS body";
    const rows = db
      .prepare(
        `WITH requested(id) AS (SELECT value FROM json_each(?)),
         direct_rows AS (
           SELECT id, merged_into_message_id, references_json
           FROM orca_team_messages
           WHERE team_id = ? AND id IN (SELECT id FROM requested)
         ),
         needed(id) AS (
           SELECT id FROM direct_rows
           UNION
           SELECT merged_into_message_id FROM direct_rows WHERE merged_into_message_id IS NOT NULL
           UNION
           SELECT je.value
           FROM direct_rows d
           JOIN json_each(d.references_json, '$.replyToMessageIds') je
           WHERE d.references_json IS NOT NULL
         ),
         resolved_needed(id) AS (
           SELECT id FROM needed
           UNION
           SELECT m.merged_into_message_id
           FROM orca_team_messages m
           WHERE m.team_id = ? AND m.id IN (SELECT id FROM needed) AND m.merged_into_message_id IS NOT NULL
         )
         SELECT
           id, team_id, sender_session_id, recipient_session_id, request_id, channel_kind,
           link_epoch, message_kind, expects_reply, references_json, assignment_id,
           ${bodyColumn}, delivery_mode, delivery_status, merged_into_message_id,
           error_code, error_message, void_notified_at, revision, created_at, updated_at
         FROM orca_team_messages
         WHERE team_id = ? AND id IN (SELECT id FROM resolved_needed)
         ORDER BY created_at ASC, rowid ASC`,
      )
      .all(JSON.stringify(ids), args.teamId, args.teamId, args.teamId) as Record<string, unknown>[];
    return {
      ok: true,
      messages: rows.map(toMessageRecord),
    };
  }

  if (args.action === 'listTeamPeerGraph') {
    const mode = args.mode ?? 'full';
    const linkRows = db
      .prepare(
        `SELECT * FROM orca_team_links WHERE team_id = ? ORDER BY created_at ASC, rowid ASC`,
      )
      .all(args.teamId) as Record<string, unknown>[];

    if (mode === 'review') {
      const messageRows = db
        .prepare(
          `SELECT
             id, team_id, sender_session_id, recipient_session_id, request_id, channel_kind,
             link_epoch, message_kind, expects_reply, references_json, assignment_id,
             CASE
               WHEN delivery_status IN ('cancelled', 'merged', 'voided_disconnected') THEN ''
               WHEN channel_kind = 'lead_report' OR message_kind = 'correction' THEN substr(body, 1, 512)
               ELSE ''
             END AS body,
             delivery_mode, delivery_status, merged_into_message_id,
             error_code, error_message, void_notified_at, revision, created_at, updated_at
           FROM orca_team_messages
           WHERE team_id = ?
             AND (
               channel_kind = 'lead_report'
               OR (channel_kind = 'peer' AND message_kind = 'correction' AND references_json IS NOT NULL)
               OR merged_into_message_id IS NOT NULL
             )
           ORDER BY created_at ASC, rowid ASC`,
        )
        .all(args.teamId) as Record<string, unknown>[];
      return {
        ok: true,
        links: linkRows.map(toLinkRecord),
        messages: messageRows.map(toMessageRecord),
      };
    }

    if (mode === 'wait') {
      const closurePrefixes = [
        'orca-peer-noreply:',
        'orca-peer-archived:',
        'orca-peer-hotoff:',
      ];
      const noticeRows = db
        .prepare(
          `SELECT DISTINCT m.session_id, m.client_id
           FROM messages m
           WHERE m.session_id IN (
             SELECT session_id FROM orca_workers WHERE team_id = ?
             UNION
             SELECT DISTINCT sender_session_id FROM orca_team_messages WHERE team_id = ? AND channel_kind = 'peer'
           )
             AND m.role = 'user'
             AND m.rewind_at IS NULL
             AND (
               m.client_id LIKE 'orca-peer-noreply:%'
               OR m.client_id LIKE 'orca-peer-archived:%'
               OR m.client_id LIKE 'orca-peer-hotoff:%'
             )`,
        )
        .all(args.teamId, args.teamId) as Array<{ session_id: string; client_id: string }>;

      const excludedNotices = new Set(normalizeIdList(args.excludeNoticeClientIds));
      const closedEntries: Array<{ s: string; q: string }> = [];
      const seenClosedEntry = new Set<string>();
      for (const row of noticeRows) {
        const sid = String(row.session_id);
        const cid = String(row.client_id);
        if (excludedNotices.has(cid)) continue;
        for (const prefix of closurePrefixes) {
          if (!cid.startsWith(prefix)) continue;
          const rest = cid.slice(prefix.length).split(':')[0] ?? '';
          for (const rawQ of rest.split(',')) {
            const qId = rawQ.trim();
            if (!qId) continue;
            const key = `${sid}\u0000${qId}`;
            if (seenClosedEntry.has(key)) continue;
            seenClosedEntry.add(key);
            closedEntries.push({ s: sid, q: qId });
          }
          break;
        }
      }

      const closedEntriesJson = JSON.stringify(closedEntries);
      const closedCanonicalRows = closedEntries.length > 0
        ? (db
            .prepare(
              `WITH alias_map(src_id, canon_id) AS (
                 SELECT id, COALESCE(merged_into_message_id, id)
                 FROM orca_team_messages
                 WHERE team_id = ? AND channel_kind = 'peer'
               )
               SELECT DISTINCT q.id AS q_id
               FROM json_each(?) ce
               LEFT JOIN alias_map am ON am.src_id = json_extract(ce.value, '$.q')
               JOIN orca_team_messages q ON q.id = COALESCE(am.canon_id, json_extract(ce.value, '$.q'))
               WHERE q.team_id = ?
                 AND q.channel_kind = 'peer'
                 AND q.sender_session_id = json_extract(ce.value, '$.s')`,
            )
            .all(args.teamId, closedEntriesJson, args.teamId) as Array<{ q_id: string }>)
        : [];
      const closedByNoticeQuestionIds = closedCanonicalRows.map((row) => String(row.q_id));
      const closedByNoticeJson = JSON.stringify(closedByNoticeQuestionIds);
      const includeIds = normalizeIdList(args.includeMessageIds);
      const includeIdsJson = JSON.stringify(includeIds);

      const messageRows = db
        .prepare(
          `WITH alias_map(src_id, canon_id) AS (
             SELECT id, COALESCE(merged_into_message_id, id)
             FROM orca_team_messages
             WHERE team_id = ? AND channel_kind = 'peer'
           ),
           closed_notice_q(q_id) AS (
             SELECT value FROM json_each(?)
           ),
           answered_q(q_id) AS (
             SELECT DISTINCT COALESCE(am.canon_id, je.value)
             FROM orca_team_messages r
             JOIN json_each(r.references_json, '$.replyToMessageIds') je
             LEFT JOIN alias_map am ON am.src_id = je.value
             JOIN orca_team_messages q ON q.id = COALESCE(am.canon_id, je.value)
             WHERE r.team_id = ?
               AND r.channel_kind = 'peer'
               AND r.references_json IS NOT NULL
               AND r.delivery_status IN ('accepted', 'delivered')
               AND q.team_id = ?
               AND q.channel_kind = 'peer'
               AND q.expects_reply = 1
               AND r.sender_session_id = q.recipient_session_id
               AND r.recipient_session_id = q.sender_session_id
           ),
           open_q(q_id) AS (
             SELECT q.id
             FROM orca_team_messages q
             WHERE q.team_id = ?
               AND q.channel_kind = 'peer'
               AND q.expects_reply = 1
               AND q.delivery_status IN ('pending', 'queued', 'accepted', 'delivered', 'uncertain')
               AND q.id NOT IN (SELECT q_id FROM answered_q)
               AND q.id NOT IN (SELECT q_id FROM closed_notice_q)
           ),
           inc_raw(id) AS (
             SELECT value FROM json_each(?)
           ),
           inc_expanded(id) AS (
             SELECT id FROM inc_raw
             UNION
             SELECT am.canon_id FROM alias_map am WHERE am.src_id IN (SELECT id FROM inc_raw)
             UNION
             SELECT COALESCE(am.canon_id, je.value)
             FROM orca_team_messages m
             JOIN json_each(m.references_json, '$.replyToMessageIds') je
             LEFT JOIN alias_map am ON am.src_id = je.value
             WHERE m.team_id = ?
               AND m.channel_kind = 'peer'
               AND m.references_json IS NOT NULL
               AND m.id IN (SELECT id FROM inc_raw)
           )
           SELECT
             m.id, m.team_id, m.sender_session_id, m.recipient_session_id, m.request_id, m.channel_kind,
             m.link_epoch, m.message_kind, m.expects_reply, m.references_json, m.assignment_id,
             '' AS body, m.delivery_mode, m.delivery_status, m.merged_into_message_id,
             m.error_code, m.error_message, m.void_notified_at, m.revision, m.created_at, m.updated_at
           FROM orca_team_messages m
           WHERE m.team_id = ?
             AND m.channel_kind = 'peer'
             AND (
               m.id IN (SELECT q_id FROM open_q)
               OR m.id IN (SELECT id FROM inc_expanded)
               OR (
                 m.delivery_status IN ('pending', 'queued', 'uncertain')
                 AND m.references_json IS NOT NULL
                 AND EXISTS (
                   SELECT 1
                   FROM json_each(m.references_json, '$.replyToMessageIds') je
                   LEFT JOIN alias_map am ON am.src_id = je.value
                   WHERE COALESCE(am.canon_id, je.value) IN (SELECT q_id FROM open_q)
                 )
               )
               OR (
                 m.references_json IS NOT NULL
                 AND EXISTS (
                   SELECT 1
                   FROM json_each(m.references_json, '$.replyToMessageIds') je
                   LEFT JOIN alias_map am ON am.src_id = je.value
                   WHERE COALESCE(am.canon_id, je.value) IN (SELECT id FROM inc_expanded)
                 )
               )
               OR (
                 m.merged_into_message_id IS NOT NULL
                 AND (
                   m.merged_into_message_id IN (SELECT q_id FROM open_q)
                   OR m.merged_into_message_id IN (SELECT id FROM inc_expanded)
                 )
               )
             )
           ORDER BY m.created_at ASC, m.rowid ASC`,
        )
        .all(
          args.teamId,
          closedByNoticeJson,
          args.teamId,
          args.teamId,
          args.teamId,
          includeIdsJson,
          args.teamId,
          args.teamId,
        ) as Record<string, unknown>[];
      return {
        ok: true,
        links: linkRows.map(toLinkRecord),
        messages: messageRows.map(toMessageRecord),
        closedByNoticeQuestionIds,
      };
    }

    const messageRows = db
      .prepare(
        `SELECT * FROM orca_team_messages WHERE team_id = ? ORDER BY created_at ASC, rowid ASC`,
      )
      .all(args.teamId) as Record<string, unknown>[];
    return {
      ok: true,
      links: linkRows.map(toLinkRecord),
      messages: messageRows.map(toMessageRecord),
    };
  }

  if (args.action === 'listActivePeerCollabTeams') {
    const rows = db
      .prepare(
        `SELECT DISTINCT t.id AS team_id
         FROM orca_teams t
         WHERE t.status = 'active'
           AND (
             EXISTS (SELECT 1 FROM orca_team_links l WHERE l.team_id = t.id)
             OR EXISTS (SELECT 1 FROM orca_team_messages m WHERE m.team_id = t.id)
           )
         ORDER BY t.created_at ASC, t.rowid ASC`,
      )
      .all() as Array<{ team_id: string }>;
    return {
      ok: true,
      teamIds: rows.map((row) => String(row.team_id)),
    };
  }

  if (args.action === 'voidPendingForTeam') {
    return runImmediate(() => {
      const excluded = new Set(normalizeIdList(args.excludeMessageIds));
      const confirmedQueued = new Set(normalizeIdList(args.confirmedQueuedMessageIds));
      const plainQueuedCache = new Map<string, Set<string>>();
      const pendingRows = db
        .prepare(
          `SELECT * FROM orca_team_messages
           WHERE team_id = ? AND channel_kind = 'peer'
             AND delivery_status IN ('pending', 'queued')`,
        )
        .all(args.teamId) as Record<string, unknown>[];
      const voidedMessages: OrcaTeamMessageRecord[] = [];
      for (const row of pendingRows) {
        const voided = settleDisconnectOrArchiveRow(row, {
          excluded,
          confirmedQueued,
          plainQueuedCache,
          reasonCode: args.reasonCode,
          reasonMessage: args.reasonMessage,
          bumpRevision: true,
          now: args.now,
        });
        if (voided) voidedMessages.push(voided);
      }
      return { ok: true, voidedMessages };
    });
  }

  throw new Error('Unknown orcaPeerCollab transaction action');
}
