import { useState, type FormEvent } from 'react';
import { request } from '../api/identity-api';

export function usePasswordRecovery() {
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');
  const [messageTone, setMessageTone] = useState<'info' | 'error' | 'success'>(
    'info',
  );

  async function send() {
    setBusy(true);
    setMessage('');
    try {
      const data = await request('recovery', { email });
      setChallenge(data.challengeId);
      setCode('');
      setMessage(data.message);
      setMessageTone('info');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Không thể kết nối. Hãy thử lại.',
      );
      setMessageTone('error');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!challenge) {
      await send();
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const data = await request('recovery/reset', {
        challengeId: challenge,
        code,
        password,
      });
      setMessage(data.message);
      setMessageTone('success');
      setDone(true);
      setCode('');
      setPassword('');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Không thể kết nối. Hãy thử lại.',
      );
      setMessageTone('error');
    } finally {
      setBusy(false);
    }
  }

  function resetChallenge() {
    setChallenge('');
    setCode('');
    setPassword('');
    setMessage('');
  }

  return {
    email,
    setEmail,
    hasChallenge: Boolean(challenge),
    code,
    setCode,
    password,
    setPassword,
    busy,
    done,
    message,
    messageTone,
    submit,
    send,
    resetChallenge,
  };
}
