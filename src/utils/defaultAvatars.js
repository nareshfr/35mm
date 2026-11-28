export const DEFAULT_AVATAR_PRESETS = [
  {
    id: "cat-headphones",
    label: "Midnight Cat",
    url: "/avatars/cat-headphones.png",
  },
  {
    id: "street-minimal",
    label: "Street Minimal",
    url: "/avatars/street-minimal.png",
  },
  {
    id: "l-coffee",
    label: "Coffee & Cake",
    url: "/avatars/l-coffee.jpg",
  },
  {
    id: "mikasa-bird",
    label: "Scarf & Dove",
    url: "/avatars/mikasa-bird.jpg",
  },
  {
    id: "batman-coffee",
    label: "Dark Knight Coffee",
    url: "/avatars/batman-coffee.png",
  },
];

export function resolveDefaultAvatarUrl(presetId) {
  const found = DEFAULT_AVATAR_PRESETS.find((p) => p.id === presetId);
  return found?.url || DEFAULT_AVATAR_PRESETS[0].url;
}
