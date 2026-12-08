import * as reservationService from '../services/reservationService.js';

export async function create(req, res) {
  const reservation = await reservationService.createReservation({
    teacherId: req.user.id,
    classroomId: req.validated.body.classroomId,
    notes: req.validated.body.notes,
    ipAddress: req.ip
  });
  res.status(201).json({ reservation });
}

export async function list(req, res) {
  const result = await reservationService.listReservations({
    actor: req.user,
    filters: req.validated.query
  });
  res.status(200).json(result);
}

export async function getById(req, res) {
  const reservation = await reservationService.getReservationById({
    actor: req.user,
    reservationId: req.validated.params.id
  });
  res.status(200).json({ reservation });
}

export async function release(req, res) {
  const reservation = await reservationService.releaseReservation({
    actorUserId: req.user.id,
    reservationId: req.validated.params.id,
    ipAddress: req.ip
  });
  res.status(200).json({ reservation });
}

export async function intervene(req, res) {
  const reservation = await reservationService.interveneReservation({
    adminUserId: req.user.id,
    reservationId: req.validated.params.id,
    reason: req.validated.body.reason,
    ipAddress: req.ip
  });
  res.status(200).json({ reservation });
}
