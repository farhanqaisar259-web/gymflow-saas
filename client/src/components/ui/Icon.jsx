const paths = {
  gameChess: <><path d="M12 2v5M9 4h6M8 9h8l-2 7 4 5H6l4-5-2-7ZM8 17h8" /><circle cx="12" cy="9" r="3" /></>,
  gameLudo: <><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="8" cy="8" r="1" /><circle cx="16" cy="8" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="8" cy="16" r="1" /><circle cx="16" cy="16" r="1" /></>,
  dashboard: <><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" /></>,
  products: <><path d="m4 7 8-4 8 4-8 4-8-4Z" /><path d="m4 7 8 4 8-4M4 7v10l8 4 8-4V7M12 11v10" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  chevronDown: <><path d="m6 9 6 6 6-6" /></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3M21 19V5a2 2 0 0 0-2-2h-6" /></>,
  arrowRight: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  building: <><path d="M3 21h18M6 21V5l6-3 6 3v16M9 9h1M14 9h1M9 13h1M14 13h1M9 17h6" /></>,
  active: <><path d="m5 12 4 4L19 6" /></>,
  pending: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  activity: <><path d="M3 12h4l2-7 4 14 2-7h6" /></>,
  gamepad: <><path d="M8.5 7h7a5.5 5.5 0 0 1 5.2 7.3l-1.1 3.2a2.3 2.3 0 0 1-3.8.9L14.5 17h-5l-1.3 1.4a2.3 2.3 0 0 1-3.8-.9l-1.1-3.2A5.5 5.5 0 0 1 8.5 7Z" /><path d="M7 12h4M9 10v4M16.5 11.5h.01M18.5 13.5h.01" /></>,
  gameReaction: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2M12 2V1M12 23v-1M22 12h1M1 12h1" /></>,
  gameMemory: <><rect x="3" y="5" width="8" height="11" rx="2" /><rect x="13" y="8" width="8" height="11" rx="2" /><path d="M6 9h2M16 12h2" /></>,
  gameTarget: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 1v4M12 19v4M1 12h4M19 12h4" /></>,
  gameSnake: <><path d="M5 7a3 3 0 1 1 3 3H7a3 3 0 0 0 0 6h6a3 3 0 1 0 0-6h-1" /><path d="M17 7h.01M20 5l2-1M20 9l2 1" /></>,
  gameRunner: <><circle cx="9" cy="5" r="2" /><path d="m8 8 4 2 2.5 4M12 10l-2 4-4 2M10 14l3 5M7 9l-3 4M16 17h5M17 13h4" /></>,
  gameEmojiBounce: <><circle cx="12" cy="8" r="4" /><path d="M9.5 8h.01M14.5 8h.01M10 10.5c1.2.8 2.8.8 4 0M4 18h6M14 15h6M8 21h8" /></>,
  sparkles: <><path d="m12 3 1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3ZM5 14l.8 2.2L8 17l-2.2.8L5 20l-.8-2.2L2 17l2.2-.8L5 14ZM19 13l.7 2.3L22 16l-2.3.7L19 19l-.7-2.3L16 16l2.3-.7L19 13Z" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  edit: <><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5Z" /></>,
  trash: <><path d="M4 7h16M9 3h6l1 4H8l1-4ZM7 7l1 14h8l1-14M10 11v6M14 11v6" /></>,
  send: <><path d="m3 3 18 9-18 9 4-9-4-9ZM7 12h14" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m4 17 4.5-4.5 3.5 3 2.5-2.5 5.5 5" /></>,
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" /></>,
  micOff: <><path d="m3 3 18 18M9 9v1a3 3 0 0 0 4.8 2.4M15 9V5a3 3 0 0 0-5.7-1.3M5 10a7 7 0 0 0 11.3 5.5M19 10a7 7 0 0 1-.8 3.2M12 17v5M8 22h8" /></>,
  video: <><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l-5-3" /></>,
  videoOff: <><path d="m3 3 18 18M16 10l5-3v10l-5-3M3 6.5A2.5 2.5 0 0 1 5.5 4h8A2.5 2.5 0 0 1 16 6.5v11A2.5 2.5 0 0 1 13.5 20h-8A2.5 2.5 0 0 1 3 17.5v-11Z" /></>,
  phone: <><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z" /></>,
  phoneOff: <><path d="m3 3 18 18M16.5 16.5l-1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1v2.3M8 9.9a16 16 0 0 0 5.1 5.4M5.1 5.1A19.6 19.6 0 0 0 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.5 2.1L8 9.9" /></>,
};

function Icon({ name, size = 20, className = "" }) {
  return (
    <svg
      aria-hidden="true"
      className={`icon ${className}`.trim()}
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      {paths[name]}
    </svg>
  );
}

export default Icon;
