export const PARTNER_FEE_OERE = 20_000;

export const WINTER_2027 = {
  id: "8296c11a-14e7-4c8e-b27d-f0a3bd4023e3",
  name: "Makkerliga 2027 Vinter",
  closes_on: "2026-12-04",
  program_on: "2026-12-07",
  last_match_on: "2027-02-21",
  play_date: "2027-02-27",
} as const;

export const PARTNER_DIVISIONS = {
  open: { name: "Åben", description: "Alle makkerpar kan deltage." },
  mix: { name: "Mix", description: "Én kvinde og én mand." },
  women: { name: "Kvinder", description: "To kvinder." },
} as const;

export type PartnerDivision = keyof typeof PARTNER_DIVISIONS;

export type PartnerRegistration = {
  id: string;
  tournament_id: string;
  payer_id: string;
  partner_id: string;
  division: PartnerDivision;
  contact_phone: string | null;
  status: "pending" | "paid" | "cancelled";
};

export type TournamentSignupData = {
  userId: string;
  preview?: true;
  open: boolean;
  paymentAvailable: boolean;
  testPayments: boolean;
  registrations: PartnerRegistration[];
  occupiedPlayers: Record<PartnerDivision, string[]>;
  players: { id: string; visningsnavn: string; koen: string | null }[];
};

export function isWoman(gender?: string | null) {
  return gender?.trim().toLowerCase() === "kvinde";
}

export const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function partnerContactPhone(value: unknown) {
  const phone = typeof value === "string" ? value.replace(/[\s()-]/g, "") : "";
  return /^\+?[0-9]{8,15}$/.test(phone) ? phone : null;
}

export function tournamentDateLabel(value: string) {
  return new Intl.DateTimeFormat("da-DK", {
    dateStyle: "long", timeZone: "Europe/Copenhagen",
  }).format(new Date(`${value}T12:00:00Z`));
}

export function copenhagenDate() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts();
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// Original payment address decoded from Makker Liga's own MobilePay QR code.
export const PARTNER_MOBILEPAY_URL = "https://qr.mobilepay.dk/vp/SRa_brZcM";
