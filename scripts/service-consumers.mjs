export const focusedServices = [
  { service: "classroom", version: "v1", client: "Classroom", marker: "classroom.googleapis.com" },
  {
    service: "driveactivity",
    version: "v2",
    client: "Driveactivity",
    marker: "driveactivity.googleapis.com",
  },
  { service: "oauth2", version: "v2", client: "Oauth2", marker: "oauth2/v2/userinfo" },
];

export const serviceConsumers = [
  ...focusedServices.map((service) => [service]),
  focusedServices,
].flatMap(consumersFor);

export function consumersFor(services) {
  return ["namespace", "subpath", "google"].map((style) => ({
    name: (services.length === 1 ? services[0].service : "All three") + " (" + style + ")",
    services,
    style,
    contents:
      (style === "google" ? 'import { google } from "googleapis-fetch";\n' : "") +
      services
        .map(({ service, version, client }) => {
          const namespace = service + "_" + version;
          if (style === "namespace")
            return `
          import { ${namespace} } from "googleapis-fetch";
          export const ${service}Client = new ${namespace}.${client}({});`;
          if (style === "subpath")
            return `
          import { ${service} } from "googleapis-fetch/${service}";
          export const ${service}Client = ${service}("${version}");`;
          return `export const ${service}Client = google.${service}("${version}");`;
        })
        .join("\n"),
  }));
}

export const calendarProfiles = [
  { name: "No auth" },
  { name: "API key", credential: "key" },
  { name: "OAuth2", credential: "OAuth2" },
  { name: "OAuth2Client (direct)", credential: "OAuth2", direct: true },
  { name: "JWT", credential: "JWT" },
  { name: "Auth.OAuth2 (namespace)", credential: "OAuth2", namespace: true },
].flatMap((profile) =>
  [false, true].map((reuse) => ({
    ...profile,
    reuse,
    name: profile.name + (reuse ? " · reused" : " · new"),
  })),
);
