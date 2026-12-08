import { listAuditLogs } from '../services/auditService.js';
import * as historyService from '../services/historyService.js';

export async function reservations(req, res) {
  const result = await historyService.getReservationHistory({
    actor: req.user,
    filters: req.validated.query
  });
  res.status(200).json(result);
}

export async function audit(req, res) {
  const result = await listAuditLogs(req.validated.query);
  res.status(200).json(result);
}
