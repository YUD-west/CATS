import * as userService from '../services/userService.js';

export async function list(_req, res) {
  const users = await userService.listUsers();
  res.status(200).json({ users });
}

export async function create(req, res) {
  const { fullName, email, password, role, department, currentAdminPassword } =
    req.validated.body;

  const user = await userService.createUser({
    actorId: req.user.id,
    fullName,
    email,
    password,
    role,
    department,
    currentAdminPassword,
    ipAddress: req.ip
  });
  res.status(201).json({ user });
}

export async function update(req, res) {
  const user = await userService.updateUser({
    actorId: req.user.id,
    targetUserId: req.validated.params.id,
    data: req.validated.body,
    ipAddress: req.ip
  });
  res.status(200).json({ user });
}
