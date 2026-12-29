import { useCallback, useEffect, useState } from 'react';
import type { AvatarTone, LocalProfile } from '../types';

const STORAGE_KEY = 'causalx_local_profile_v1';
const EVENT_NAME = 'causalx:profile-updated';

export const DEFAULT_LOCAL_PROFILE: LocalProfile = {
  displayName: 'Local Reviewer',
  email: '',
  role: 'Incident Reviewer',
  avatarTone: 'blue',
  historyPageSize: 10,
  compactTables: false,
};

export const AVATAR_TONE_CLASSES: Record<AvatarTone, { bg: string; text: string; border: string; label: string }> = {
  blue: { bg: 'bg-[#EAF3FF]', text: 'text-[#1F4F9E]', border: 'border-[#CFE0FB]', label: 'Sky Blue' },
  mint: { bg: 'bg-[#E8F7F1]', text: 'text-[#166047]', border: 'border-[#BFE4D4]', label: 'Mint Green' },
  lavender: { bg: 'bg-[#F1ECFF]', text: 'text-[#4E3299]', border: 'border-[#DCD2F8]', label: 'Lavender' },
  peach: { bg: 'bg-[#FFF2E6]', text: 'text-[#944A18]', border: 'border-[#F4D5B8]', label: 'Peach' },
  rose: { bg: 'bg-[#FCECF1]', text: 'text-[#912C4E]', border: 'border-[#F0C6D4]', label: 'Rose' },
};

export function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function readProfile(): LocalProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LOCAL_PROFILE;
    const parsed = JSON.parse(raw) as Partial<LocalProfile>;
    const validSize = parsed.historyPageSize === 20 || parsed.historyPageSize === 50 ? parsed.historyPageSize : 10;
    const validTone: AvatarTone =
      parsed.avatarTone && parsed.avatarTone in AVATAR_TONE_CLASSES ? parsed.avatarTone : 'blue';
    return {
      displayName: typeof parsed.displayName === 'string' && parsed.displayName.trim() ? parsed.displayName : DEFAULT_LOCAL_PROFILE.displayName,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      role: typeof parsed.role === 'string' && parsed.role.trim() ? parsed.role : DEFAULT_LOCAL_PROFILE.role,
      avatarTone: validTone,
      historyPageSize: validSize,
      compactTables: Boolean(parsed.compactTables),
    };
  } catch {
    return DEFAULT_LOCAL_PROFILE;
  }
}

export function useLocalProfile() {
  const [profile, setProfile] = useState<LocalProfile>(() => readProfile());

  useEffect(() => {
    const onSync = () => setProfile(readProfile());
    window.addEventListener(EVENT_NAME, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(EVENT_NAME, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const updateProfile = useCallback((next: Partial<LocalProfile>) => {
    const merged: LocalProfile = { ...readProfile(), ...next };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage quota errors
    }
    setProfile(merged);
    window.dispatchEvent(new Event(EVENT_NAME));
  }, []);

  const resetProfile = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setProfile(DEFAULT_LOCAL_PROFILE);
    window.dispatchEvent(new Event(EVENT_NAME));
  }, []);

  return { profile, updateProfile, resetProfile };
}
