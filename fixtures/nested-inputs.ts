import type { calendar_v3, drive_v3 } from "googleapis";
import type {
  calendar_v3 as calendar,
  drive_v3 as drive,
} from "../packages/googleapis-fetch/dist/types/googleapis-fetch/src/index.js";

const event = { creator: { email: null } };
const file = { capabilities: { canEdit: null } };

event satisfies calendar.Schema$Event;
file satisfies drive.Schema$File;
// @ts-expect-error The pinned Google client accepts omitted email but rejects null
event satisfies calendar_v3.Schema$Event;
// @ts-expect-error The pinned Google client accepts omitted canEdit but rejects null
file satisfies drive_v3.Schema$File;
