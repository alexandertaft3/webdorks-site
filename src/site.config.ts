// Single source for contact details and site facts.
export const site = {
  name: "The Web Dorks",
  url: "https://thewebdorks.com",
  founded: 2010,
  founder: "Alexander Taft",
  location: "Washington, DC",
  email: "alex@thewebdorks.com",
  description:
    "Fast, beautiful, secure websites for nonprofits and small businesses. Web design and development in Washington, DC since 2010.",
} as const;

export const mailto = (subject = "New project inquiry") =>
  `mailto:${site.email}?subject=${encodeURIComponent(subject)}`;

export const yearsInBusiness = () => new Date().getFullYear() - site.founded;
