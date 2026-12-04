import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import {
  outingExpectedAccountHeader,
  publicTripResponseSchema,
  tripDeletedResponseSchema,
  tripInvitationChangedResponseSchema,
  tripInvitationResponseSchema,
  tripListResponseSchema,
  tripResponseSchema,
} from '@goease/contracts';
import { TripError } from '../rules/trips.rules.js';
import type { tripInvitationService } from '../services/trip-invitation.service.js';
import type { tripsService } from '../services/trips.service.js';

const actor = (res: Response) => ({
  id: String(res.locals.account.id),
  requestId: String(res.locals.requestId),
});

export function tripsController(
  trips: ReturnType<typeof tripsService>,
  invitations: ReturnType<typeof tripInvitationService>,
) {
  const list: RequestHandler = async (req, res) => {
    res.json(
      tripListResponseSchema.parse({
        ok: true,
        data: await trips.list(actor(res).id, req.query),
      }),
    );
  };
  const detail: RequestHandler = async (req, res) => {
    res.json(
      tripResponseSchema.parse({
        ok: true,
        data: await trips.detail(actor(res).id, req.params.id),
      }),
    );
  };
  const create: RequestHandler = async (req, res) => {
    const { created, data } = await trips.create(
      actor(res),
      req.get(outingExpectedAccountHeader),
      req.body,
    );
    res
      .status(created ? 201 : 200)
      .json(tripResponseSchema.parse({ ok: true, data }));
  };
  const update: RequestHandler = async (req, res) => {
    res.json(
      tripResponseSchema.parse({
        ok: true,
        data: await trips.update(actor(res), req.params.id, req.body),
      }),
    );
  };
  const remove: RequestHandler = async (req, res) => {
    res.json(
      tripDeletedResponseSchema.parse({
        ok: true,
        data: await trips.remove(actor(res), req.params.id, req.body),
      }),
    );
  };
  const invite: RequestHandler = async (req, res) => {
    res.json(
      tripInvitationResponseSchema.parse({
        ok: true,
        data: await invitations.ensure(actor(res), req.params.id, req.body),
      }),
    );
  };
  const expiry: RequestHandler = async (req, res) => {
    res.json(
      tripInvitationChangedResponseSchema.parse({
        ok: true,
        data: await invitations.changeExpiry(
          actor(res),
          req.params.id,
          req.params.shareId,
          req.body,
        ),
      }),
    );
  };
  const revoke: RequestHandler = async (req, res) => {
    res.json(
      tripInvitationChangedResponseSchema.parse({
        ok: true,
        data: await invitations.revoke(
          actor(res),
          req.params.id,
          req.params.shareId,
        ),
      }),
    );
  };
  const readPublic: RequestHandler = async (req, res) => {
    const token = /^Bearer (\S+)$/i.exec(req.get('Authorization') ?? '')?.[1];
    res.json(
      publicTripResponseSchema.parse({
        ok: true,
        data: await invitations.readPublic(token),
      }),
    );
  };
  const authorize: RequestHandler = (req, res, next) => {
    if (res.locals.account.role !== 'traveler')
      throw new TripError(
        403,
        'FORBIDDEN',
        'Chuyến đi dành cho tài khoản người đi chơi.',
      );
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (req.get('Origin') !==
        (process.env.GOEASE_WEB_ORIGIN ?? 'http://localhost:5181') ||
        !req.is('application/json'))
    )
      throw new TripError(403, 'INVALID_ORIGIN', 'Yêu cầu không hợp lệ.');
    next();
  };
  const privacy: RequestHandler = (_req, res, next) => {
    res.set({
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
    });
    next();
  };
  const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (error instanceof TripError) {
      res.status(error.status).json({
        ok: false,
        error: { code: error.code, message: error.message },
      });
      return;
    }
    next(error);
  };
  return {
    list,
    detail,
    create,
    update,
    remove,
    invite,
    expiry,
    revoke,
    readPublic,
    authorize,
    privacy,
    errors,
  };
}
