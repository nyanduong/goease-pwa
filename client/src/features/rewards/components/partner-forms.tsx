import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { RewardOffer } from '@goease/contracts';
import { button, Field, Group } from './reward-ui';
export type SaveChange = (path: string, body: unknown) => Promise<boolean>;
function Form({
  children,
  submit,
  label,
  busy,
}: {
  children: ReactNode;
  submit: (values: FormData) => Promise<boolean>;
  label: string;
  busy: boolean;
}) {
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await submit(new FormData(form))) form.reset();
  }
  return (
    <form className="grid gap-3" onSubmit={save}>
      {children}
      <button className={button} disabled={busy}>
        {label}
      </button>
    </form>
  );
}
export function PartnerSetup({
  save,
  busy,
}: {
  save: SaveChange;
  busy: boolean;
}) {
  return (
    <Group title="Xác minh đối tác mẫu">
      <Form
        label="Xác minh và gửi lời mời"
        busy={busy}
        submit={(v) =>
          save('partners', {
            partner: v.get('partner'),
            venue: v.get('venue'),
            managerEmail: v.get('email'),
            quota: Number(v.get('quota')),
          })
        }
      >
        <Field label="Tên đối tác" name="partner" maxLength={160} />
        <Field label="Điểm sử dụng" name="venue" maxLength={160} />
        <Field label="Email người phụ trách" type="email" name="email" />
        <Field
          label="Hạn mức voucher của đối tác"
          type="number"
          name="quota"
          min={1}
          max={100000}
        />
      </Form>
    </Group>
  );
}
export function StaffInvite({
  save,
  busy,
  venueId,
}: {
  save: SaveChange;
  busy: boolean;
  venueId: string;
}) {
  return (
    <Group title="Mời nhân viên">
      <Form
        label="Gửi lời mời tại điểm này"
        busy={busy}
        submit={(v) => save('staff', { venueId, email: v.get('email') })}
      >
        <Field label="Email nhân viên" name="email" type="email" />
      </Form>
    </Group>
  );
}
export function ProposalForm({
  save,
  busy,
  venueId,
  previous,
  done,
}: {
  save: SaveChange;
  busy: boolean;
  venueId: string;
  previous: RewardOffer | null;
  done: () => void;
}) {
  const forInput = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  };
  return (
    <Group title={previous ? 'Đề xuất phiên bản mới' : 'Đề xuất ưu đãi'}>
      <Form
        busy={busy}
        label="Gửi duyệt"
        submit={async (v) => {
          const result = await save('offers', {
            venueId,
            ...(previous ? { previousId: previous.id } : {}),
            title: v.get('title'),
            benefit: v.get('benefit'),
            conditions: v.get('conditions'),
            sponsor: v.get('sponsor'),
            quota: Number(v.get('quota')),
            startsAt: new Date(String(v.get('start'))).toISOString(),
            endsAt: new Date(String(v.get('end'))).toISOString(),
          });
          if (result) done();
          return result;
        }}
      >
        <Field
          label="Tên ưu đãi"
          name="title"
          maxLength={160}
          defaultValue={previous?.title}
        />
        <Field
          label="Quyền lợi"
          name="benefit"
          maxLength={160}
          defaultValue={previous?.benefit}
        />
        <Field
          label="Điều kiện sử dụng"
          name="conditions"
          maxLength={600}
          defaultValue={previous?.conditions}
        />
        <Field
          label="Bên tài trợ"
          name="sponsor"
          maxLength={160}
          defaultValue={previous?.sponsor}
        />
        <Field
          label="Tổng số voucher"
          name="quota"
          type="number"
          min={1}
          max={100000}
          defaultValue={previous?.quota}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Từ lúc"
            name="start"
            type="datetime-local"
            defaultValue={previous ? forInput(previous.startsAt) : undefined}
          />
          <Field
            label="Đến lúc"
            name="end"
            type="datetime-local"
            defaultValue={previous ? forInput(previous.endsAt) : undefined}
          />
        </div>
      </Form>
      {previous && (
        <button className="return-link w-fit" onClick={done}>
          Hủy chỉnh sửa
        </button>
      )}
    </Group>
  );
}
export function ReviewAction({
  save,
  busy,
  offer,
}: {
  save: SaveChange;
  busy: boolean;
  offer: RewardOffer;
}) {
  const [reason, setReason] = useState('');
  const pause = offer.status === 'live';
  if (offer.status === 'superseded') return null;
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await save(`offers/${offer.id}/review`, {
            action: pause ? 'pause' : 'publish',
            reason,
          })
        )
          setReason('');
      }}
    >
      <Field
        label="Lý do quyết định"
        value={reason}
        maxLength={600}
        onChange={(e) => setReason(e.target.value)}
      />
      <button className={button} disabled={busy}>
        {pause ? 'Tạm dừng phát hành' : 'Duyệt và phát hành'}
      </button>
    </form>
  );
}
