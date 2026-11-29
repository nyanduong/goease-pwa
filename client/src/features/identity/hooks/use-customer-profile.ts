import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../api/identity-api';
import { parsePreferences } from '../utils/parse-preferences';

export function useCustomerProfile(
  onProfileLoaded?: (displayName: string) => void,
) {
  const [name, setName] = useState('');
  const [preferences, setPreferences] = useState('');
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [profileFeedback, setProfileFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  async function load() {
    setLoadingProfile(true);
    setLoadError('');
    try {
      const data = await request('profile');
      setName(data.display_name);
      setPreferences(data.discovery_preferences);
      setReady(true);
      onProfileLoaded?.(data.display_name ?? '');
    } catch {
      setLoadError('Chưa tải được hồ sơ. Vui lòng thử lại.');
    } finally {
      setLoadingProfile(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const selectedTokens = parsePreferences(preferences);
  const selectedLower = new Set(
    selectedTokens.map((item) => item.toLocaleLowerCase('vi')),
  );

  function isPresetSelected(label: string) {
    return selectedLower.has(label.toLocaleLowerCase('vi'));
  }

  function togglePreset(label: string) {
    const normalized = label.toLocaleLowerCase('vi');
    let next: string[];
    if (isPresetSelected(label)) {
      next = selectedTokens.filter(
        (item) => item.toLocaleLowerCase('vi') !== normalized,
      );
    } else {
      next = [...selectedTokens, label];
    }
    const joined = next.join(', ');
    if (joined.length <= 500) {
      setPreferences(joined);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSavingProfile(true);
    setProfileFeedback(null);
    try {
      const data = await request('profile', {
        displayName: name,
        discoveryPreferences: preferences,
      });
      setProfileFeedback({ tone: 'success', text: data.message });
      onProfileLoaded?.(name);
    } catch (error) {
      setProfileFeedback({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Không thể kết nối. Hãy thử lại.',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  return {
    name,
    setName,
    preferences,
    setPreferences,
    loadingProfile,
    savingProfile,
    ready,
    loadError,
    profileFeedback,
    load,
    isPresetSelected,
    togglePreset,
    saveProfile,
  };
}
