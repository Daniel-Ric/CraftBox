import type { LucideIcon } from "lucide-react";

export default function HeaderActionIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon size={15} aria-hidden="true" />;
}
