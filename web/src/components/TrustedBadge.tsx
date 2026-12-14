import { ShieldCheckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function TrustedBadge() {
  return (
    <Badge className="bg-emerald-100 text-emerald-900">
      <ShieldCheckIcon aria-hidden />
      Trusted lender
    </Badge>
  );
}
