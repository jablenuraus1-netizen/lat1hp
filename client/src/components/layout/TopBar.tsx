import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Mail,
  Moon,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuthStore } from '../../store/auth.store';
import { useUiStore } from '../../store/ui.store';
import { Avatar } from '../ui/Avatar';
import { UniversalSearchModal } from './UniversalSearch';

export function TopBar() {
  const user = useAuthStore((s) => s.user);
  const {
    darkMode,
    toggleDarkMode,
    universalSearchOpen,
    universalSearchSeed,
    openUniversalSearch,
    closeUniversalSearch,
  } = useUiStore();
  const navigate = useNavigate();

  const [now, setNow] = useState(() => new Date());
  const desktopSearchTriggerRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Update date pill every minute
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (universalSearchOpen) {
          closeUniversalSearch();
        } else {
          openUniversalSearch('');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [universalSearchOpen, openUniversalSearch, closeUniversalSearch]);

  const { data: healthOk } = useQuery({
    queryKey: ['health-pill'],
    queryFn: async () => {
      try {
        const res = await fetch('/api/health');
        return res.ok;
      } catch {
        return false;
      }
    },
    refetchInterval: 60_000,
    initialData: true,
  });

  const { data: notifData } = useQuery<any>({
    queryKey: ['system-notifications'],
    queryFn: () => apiFetch('/system/notifications'),
    staleTime: 30_000,
  });

  const unreadCount: number = useMemo(() => {
    if (typeof notifData?.summary?.unread === 'number') return notifData.summary.unread;
    if (typeof notifData?.summary?.unreadCount === 'number') return notifData.summary.unreadCount;
    const list: any[] = notifData?.notifications ?? [];
    return list.filter((n) => !n.isRead && !n.readAt).length;
  }, [notifData]);

  const unreadMailCount: number = useMemo(() => {
    const list: any[] = notifData?.notifications ?? [];
    const unreadNotices = list.filter(
      (n) => !n.isRead && !n.readAt && ['Approvals', 'HR', 'Billing', 'System'].includes(n.category),
    ).length;
    const announcements = Number(notifData?.summary?.announcementsCount ?? notifData?.announcements?.length ?? 0);
    return unreadNotices > 0 ? unreadNotices : announcements;
  }, [notifData]);

  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || 'Super User';

  return (
    <>
      <header className="shrink-0 z-30 flex flex-col gap-2 px-4 md:px-6 pt-3 pb-2">
        {/* Main Row */}
        <div className="flex items-center justify-between gap-3">
          {/* Left: Live Date Pill + Always-visible wide Universal Search Bar (Desktop/Tablet) */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="hidden xl:inline-flex items-center gap-2 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 px-3.5 py-2 text-xs font-medium text-[#232A3F] dark:text-[#EEF0F6] whitespace-nowrap shrink-0 min-h-[42px]"
              title={healthOk ? 'Hospital systems live' : 'Reconnecting'}
            >
              <span
                className={`h-2 w-2 rounded-full ${healthOk ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              <span className="tabular-nums">{formattedDate}</span>
            </div>

            {/* Wide Pill-Shaped Universal Search Input (Desktop & Tablet) */}
            <div className="hidden md:flex items-center gap-2.5 w-full min-w-[280px] max-w-[440px] rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 hover:border-[#7FD1C3] focus-within:border-[#7FD1C3] focus-within:ring-2 focus-within:ring-[#7FD1C3]/35 px-4 min-h-[44px] shadow-[0_2px_10px_rgba(35,42,63,0.04)] transition-all">
              <Search className="h-5 w-5 shrink-0 text-[#232A3F]/55 dark:text-[#EEF0F6]/55" />
              <input
                ref={desktopSearchTriggerRef}
                type="text"
                readOnly={false}
                value=""
                onClick={() => openUniversalSearch('')}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) openUniversalSearch(val);
                }}
                placeholder="Search patients, doctors, modules, IDs…"
                aria-label="Universal search"
                className="flex-1 min-w-0 bg-transparent text-sm text-[#232A3F] dark:text-[#EEF0F6] placeholder:text-[#232A3F]/55 dark:placeholder:text-[#EEF0F6]/50 outline-none cursor-text"
              />
              <kbd className="inline-flex items-center rounded-full bg-[#F6F3EC] dark:bg-[#141824] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#232A3F]/75 dark:text-[#EEF0F6]/75 whitespace-nowrap shrink-0">
                {isMac ? '⌘K' : 'Ctrl+K'}
              </kbd>
            </div>

            {/* Mobile compact brand/date indicator */}
            <div className="flex md:hidden items-center gap-2 min-w-0">
              <span
                className={`h-2.5 w-2.5 rounded-full shrink-0 ${healthOk ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              <span className="text-sm font-bold tracking-tight text-[#232A3F] dark:text-[#EEF0F6] truncate">
                Evercare
              </span>
            </div>
          </div>

          {/* Right Actions: Search, Notifications, Messages, Theme, Settings, Squircle Profile Avatar */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openUniversalSearch('')}
              aria-label="Search"
              title={`Search (${isMac ? '⌘K' : 'Ctrl+K'})`}
              className="h-11 w-11 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-center text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3]/25 hover:border-[#7FD1C3] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
            >
              <Search className="h-[19px] w-[19px]" strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label={`Notifications (${unreadCount} unread)`}
              title={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              className="relative h-11 w-11 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-center text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3]/25 hover:border-[#7FD1C3] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
            >
              <Bell className="h-[19px] w-[19px]" strokeWidth={1.9} />
              {unreadCount > 0 && (
                <span
                  className="absolute top-0.5 right-0.5 h-2.5 w-2.5 rounded-full bg-[#B91C1C] ring-2 ring-[#F6F3EC] dark:ring-[#141824]"
                  aria-hidden="true"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label={`Messages (${unreadMailCount} unread)`}
              title={unreadMailCount > 0 ? `Messages & Notices (${unreadMailCount})` : 'Messages & Notices'}
              className="relative h-11 w-11 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-center text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3]/25 hover:border-[#7FD1C3] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
            >
              <Mail className="h-[19px] w-[19px]" strokeWidth={1.9} />
              {unreadMailCount > 0 && (
                <span
                  className="absolute top-0.5 right-0.5 h-2.5 w-2.5 rounded-full bg-[#B91C1C] ring-2 ring-[#F6F3EC] dark:ring-[#141824]"
                  aria-hidden="true"
                />
              )}
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="h-11 w-11 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 flex items-center justify-center text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3]/25 hover:border-[#7FD1C3] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
            >
              {darkMode ? <Moon className="h-[19px] w-[19px]" strokeWidth={1.9} /> : <Sun className="h-[19px] w-[19px]" strokeWidth={1.9} />}
            </button>

            <button
              type="button"
              onClick={() => navigate('/settings')}
              aria-label="Settings"
              title="Settings"
              className="hidden sm:flex h-11 w-11 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 items-center justify-center text-[#232A3F] dark:text-[#EEF0F6] hover:bg-[#7FD1C3]/25 hover:border-[#7FD1C3] transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
            >
              <Settings className="h-[19px] w-[19px]" strokeWidth={1.9} />
            </button>

            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label="Open profile"
              title={fullName}
              className="h-11 w-11 rounded-[16px] overflow-hidden border border-[#232A3F]/12 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] hover:ring-2 hover:ring-[#7FD1C3] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3] shrink-0"
            >
              <Avatar
                src={user?.avatarUrl}
                name={fullName}
                size="md"
                shape="rounded"
                className="!w-full !h-full !rounded-[15px] !border-0"
              />
            </button>
          </div>
        </div>

        {/* Mobile Full-Width Search Trigger (<768px) */}
        <button
          ref={mobileSearchTriggerRef}
          type="button"
          onClick={() => openUniversalSearch('')}
          className="md:hidden w-full min-h-[44px] flex items-center justify-between gap-2 rounded-full bg-[#FFFFFF] dark:bg-[#1D2334] border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 px-4 text-left text-sm text-[#232A3F]/60 dark:text-[#EEF0F6]/55 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7FD1C3]"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0 truncate">
            <Search className="h-5 w-5 shrink-0 text-[#232A3F]/55 dark:text-[#EEF0F6]/55" />
            <span className="truncate">Search patients, doctors, modules, IDs…</span>
          </span>
        </button>
      </header>

      <UniversalSearchModal
        open={universalSearchOpen}
        initialQuery={universalSearchSeed}
        onClose={closeUniversalSearch}
        restoreFocusRef={desktopSearchTriggerRef}
      />
    </>
  );
}
