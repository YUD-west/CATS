import * as classroomService from '../services/classroomService.js';

export async function list(req, res) {
  const result = await classroomService.listClassrooms(req.validated.query);
  res.status(200).json(result);
}

export async function getById(req, res) {
  const classroom = await classroomService.getClassroomById(req.validated.params.id);
  res.status(200).json({ classroom });
}

export async function create(req, res) {
  const classroom = await classroomService.createClassroom({
    actorId: req.user.id,
    data: req.validated.body,
    ipAddress: req.ip
  });
  res.status(201).json({ classroom });
}

export async function update(req, res) {
  const classroom = await classroomService.updateClassroom({
    actorId: req.user.id,
    classroomId: req.validated.params.id,
    data: req.validated.body,
    ipAddress: req.ip
  });
  res.status(200).json({ classroom });
}

export async function updateStatus(req, res) {
  const classroom = await classroomService.updateClassroomStatus({
    actorId: req.user.id,
    classroomId: req.validated.params.id,
    operationalStatus: req.validated.body.operationalStatus,
    reason: req.validated.body.reason,
    ipAddress: req.ip
  });
  res.status(200).json({ classroom });
}

export async function remove(req, res) {
  const result = await classroomService.deleteClassroom({
    actorId: req.user.id,
    classroomId: req.validated.params.id,
    ipAddress: req.ip
  });
  res.status(200).json(result);
}
