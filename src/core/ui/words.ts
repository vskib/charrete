/** Shows stored names such as SITE_ANALYSIS as "Site analysis"; anything else is unchanged. */
export const words = (name: string) =>
  /^[A-Z_]{3,}$/.test(name) ? name[0] + name.slice(1).toLowerCase().replace(/_/g, ' ') : name;
