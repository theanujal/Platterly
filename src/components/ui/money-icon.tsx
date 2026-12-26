"use client";

import { DollarSign, IndianRupee, PoundSterling } from "lucide-react";
import { useMoney } from "@/lib/money/use-money";

/** The kitchen's own currency sign for a price field (#201): rupee, pound, or dollar for USD, CAD and AUD. */
export function MoneyIcon({ className }: { className?: string }) {
  const { currency } = useMoney();
  const Icon = currency === "INR" ? IndianRupee : currency === "GBP" ? PoundSterling : DollarSign;
  return <Icon className={className} />;
}
