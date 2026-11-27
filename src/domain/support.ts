import type { SupportResource } from "./types";

export const supportResources: SupportResource[] = [
  {
    id: "ke-emergency",
    name: "Kenya emergency services",
    kind: "emergency",
    description:
      "If you are in immediate danger or may hurt yourself, call emergency services now.",
    phones: ["999", "112"],
    url: "https://nationalpolice.go.ke/sites/default/files/2026-04/NPS%20Handbook_2025.pdf",
    verifiedAt: "2026-11-27",
  },
  {
    id: "trusted-person",
    name: "Someone you trust",
    kind: "trusted",
    description:
      "Call or message someone you trust and ask them to stay with you or help you get support. You could say, “I need support right now. Can you call me or come sit with me?”",
  },
  {
    id: "befrienders-ke",
    name: "Befrienders Kenya",
    kind: "helpline",
    description:
      "Free, confidential emotional support. Monday to Friday, 9 am to 5 pm Kenya time.",
    phones: ["+254 722 178177"],
    phoneLinks: ["tel:+254722178177?oai_link_source=model_response_hotline"],
    url: "https://befrienderske.org/",
    verifiedAt: "2026-11-27",
  },
  {
    id: "campus-uon",
    name: "University of Nairobi counselling",
    kind: "campus",
    description:
      "Counselling information from the Dean of Students office for University of Nairobi students. If you attend another institution, contact your own campus welfare office.",
    url: "https://studentlife.uonbi.ac.ke/basic-page/counselling",
    verifiedAt: "2026-11-27",
  },
];
