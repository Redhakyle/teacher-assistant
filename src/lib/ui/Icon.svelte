<script lang="ts" module>
  // Simple 24px line icons (stroke = currentColor), drawn for this app.
  export const ICONS = {
    classes: '<path d="M3 9l9-5 9 5-9 5-9-5z"/><path d="M7 11.2V16c0 1.3 2.2 3 5 3s5-1.7 5-3v-4.8"/><path d="M21 9v5"/>',
    dashboard: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M21 20H3"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    private: '<path d="M4 18l-1-10 5 4 4-7 4 7 5-4-1 10z"/><path d="M5 21h14"/>',
    more: '<circle cx="6" cy="6" r="1.6"/><circle cx="12" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/><circle cx="6" cy="18" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    chevron: '<path d="M9.5 6l6 6-6 6"/>',
    up: '<path d="M6 14.5l6-6 6 6"/>',
    down: '<path d="M6 9.5l6 6 6-6"/>',
    back: '<path d="M14.5 6l-6 6 6 6"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    bell: '<path d="M6 16V11a6 6 0 1112 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 004 0"/>',
    attendance: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V2.8h6V4"/><path d="M8.5 12.5l2.3 2.3 4.7-4.8"/>',
    participation: '<path d="M8 11V5.5a1.5 1.5 0 013 0V10"/><path d="M11 10V4.5a1.5 1.5 0 013 0V10"/><path d="M14 10V6a1.5 1.5 0 013 0v7.5a6.5 6.5 0 01-6.5 6.5h-.3a6 6 0 01-4.9-2.5L3.7 14a1.5 1.5 0 012.4-1.8L8 14"/>',
    behavior: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.2a4.2 4.2 0 007 0"/><path d="M9 9.8h.01M15 9.8h.01" stroke-width="2.6"/>',
    copybook: '<path d="M5 4.5A1.5 1.5 0 016.5 3H19v16H6.5A1.5 1.5 0 005 20.5z"/><path d="M5 20.5A1.5 1.5 0 006.5 22H19v-3"/><path d="M9 7h6"/>',
    assignments: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
    tests: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
    exams: '<circle cx="12" cy="9" r="5.5"/><path d="M8.6 13.4L7 21l5-2.6 5 2.6-1.6-7.6"/>',
    seating: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    timetable: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    export: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 14v4.5A2.5 2.5 0 007.5 21h9a2.5 2.5 0 002.5-2.5V14"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    backup: '<path d="M7 18a4.5 4.5 0 01-.6-9A6 6 0 0118 8.5a4 4 0 01-.5 8"/><path d="M12 12v8M9 15l3-3 3 3"/>',
    language: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18.5 14.8c1.6.8 2.7 2.5 3 5.2"/>',
    payment: '<rect x="2.5" y="5.5" width="19" height="13" rx="3"/><path d="M2.5 10h19M6.5 14.5h3"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 018 0v3"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/>',
    cloud: '<path d="M7 19a4.5 4.5 0 01-.6-9A6 6 0 0118 9.5 4.8 4.8 0 0117.5 19z"/>',
    cloudOff: '<path d="M3 3l18 18"/><path d="M8.5 8.4A6 6 0 0118 9.5a4.8 4.8 0 012.3 8.2M16.5 19H7a4.5 4.5 0 01-1.4-8.8"/>',
    cloudCheck: '<path d="M7 19a4.5 4.5 0 01-.6-9A6 6 0 0118 9.5 4.8 4.8 0 0117.5 19z"/><path d="M9.5 14l2 2 3.5-3.5"/>',
    sync: '<path d="M20 11a8 8 0 00-14.3-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0014.3 4.5L20 16"/><path d="M20 20v-4h-4"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4"/><path d="M12 17.2v.1"/>',
    trash: '<path d="M4 7h16"/><path d="M9.5 7V4.5h5V7"/><path d="M6 7l1 12.5a1.5 1.5 0 001.5 1.4h7a1.5 1.5 0 001.5-1.4L18 7"/><path d="M10 11v6M14 11v6"/>',
    // Lesson Timer
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.8h5M12 2.8V6M18.2 6.8l1.3-1.3"/>',
    play: '<path d="M8 5.2v13.6l10.8-6.8z"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    skip: '<path d="M6 5.5v13l9.5-6.5z"/><path d="M18.5 5.5v13"/>',
    restart: '<path d="M4.5 12a7.5 7.5 0 107.5-7.5c-2.6 0-4.8 1.2-6.3 3.2"/><path d="M5 3.8v4.4h4.4"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
    sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z"/><path d="M15.500 9a4.200 4.200 0 010 6M18 6.500a8 8 0 010 11"/>',
    mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>',
    edit: '<path d="M4 20l1-4.200L16.200 4.600a1.800 1.800 0 012.600 0l.6.6a1.800 1.800 0 010 2.600L8.200 19z"/><path d="M14.500 6.300l3.200 3.200"/>',
    float: '<path d="M20.5 10V7A2.5 2.5 0 0018 4.5H6A2.5 2.5 0 003.5 7v9A2.5 2.5 0 006 18.5h3"/><rect x="12" y="13" width="8.5" height="6.5" rx="1.8"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.5"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0013 3.5H6A2.5 2.5 0 003.5 6v7A2.5 2.5 0 006 15.5h2.5"/>',
    book: '<path d="M12 6.5C10 5 7 4.5 3.5 4.8v13.4c3.5-.3 6.5.2 8.5 1.7 2-1.5 5-2 8.5-1.7V4.8C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13.4"/>',
    headphones: '<path d="M4.5 15v-2.5a7.5 7.5 0 0115 0V15"/><rect x="3.5" y="14" width="4" height="6" rx="1.8"/><rect x="16.5" y="14" width="4" height="6" rx="1.8"/>',
    speech: '<path d="M6 4.5h12A2.5 2.5 0 0120.5 7v7a2.5 2.5 0 01-2.5 2.5h-6L7 20.5v-4H6A2.5 2.5 0 013.5 14V7A2.5 2.5 0 016 4.5z"/><path d="M8 9h8M8 12.5h5"/>',
    board: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20.5l2-4.5M16 20.5l-2-4.5M7 8.5h7M7 11.8h4"/>',
    bulb: '<path d="M9 17v-1.5c0-1-.7-1.7-1.3-2.5a5.5 5.5 0 118.6 0c-.6.8-1.3 1.5-1.3 2.5V17z"/><path d="M10 20.5h4"/>',
    question: '<circle cx="12" cy="12" r="8.5"/><path d="M9.7 9.7a2.4 2.4 0 114 1.8c-.9.7-1.7 1.2-1.7 2.3"/><path d="M12 16.7v.1"/>',
    star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.2 9.2v5.6l4.6-2.8z"/>',
    cup: '<path d="M5 9h11.5v5.5A4.5 4.5 0 0112 19H9.5A4.5 4.5 0 015 14.5z"/><path d="M16.5 10.5h1a2.5 2.5 0 010 5h-1.2M8.5 6V3.5M12.5 6V3.5"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5M10 20v-5.5h4V20"/>'
  } as const;
  export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
  let { name, size = 24, stroke = 1.9, label }: { name: IconName; size?: number; stroke?: number; label?: string } = $props();
</script>

<svg
  class="icon"
  class:flip={name === 'chevron' || name === 'back' || name === 'undo'}
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>{@html ICONS[name]}</svg>

<style>
  .icon { flex: none; display: block; }
  /* Directional icons mirror in Arabic (RTL). */
  :global([dir='rtl']) .flip { transform: scaleX(-1); }
</style>
