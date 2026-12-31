export const registry = [
  { name: "admin", versions: ["directory_v1", "reports_v1", "datatransfer_v1"], standalone: false },
  { name: "bigquery", versions: ["v2"], standalone: false },
  { name: "calendar", versions: ["v3"], standalone: true },
  { name: "chat", versions: ["v1"], standalone: true },
  { name: "classroom", versions: ["v1"], standalone: false },
  { name: "docs", versions: ["v1"], standalone: true },
  { name: "drive", versions: ["v3"], standalone: true },
  { name: "driveactivity", versions: ["v2"], standalone: false },
  { name: "forms", versions: ["v1"], standalone: true },
  { name: "gmail", versions: ["v1"], standalone: true },
  { name: "meet", versions: ["v2"], standalone: true },
  { name: "oauth2", versions: ["v2"], standalone: false },
  { name: "people", versions: ["v1"], standalone: true },
  { name: "sheets", versions: ["v4"], standalone: true },
  { name: "slides", versions: ["v1"], standalone: true },
  { name: "tasks", versions: ["v1"], standalone: true },
  { name: "youtube", versions: ["v3"], standalone: false },
];

export const services = registry.filter((api) => api.standalone).map((api) => api.name);
export const subpaths = registry.filter((api) => !api.standalone).map((api) => api.name);
