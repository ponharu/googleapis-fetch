# Service type comparison

Run `bun install --frozen-lockfile`, `bun run build` and `node scripts/compare-types.mjs`.
Add `--write` to the last command to refresh this report after reviewing differences.

Names count shared names over all names in googleapis 191.0.0, by version namespace.
Fields are declared directly on Schema$ and Params$ interfaces, excluding inherited defaults.
Exact counts identical printed annotations and optionality over shared fields.
Mutual counts shared field values assignable in both directions under strict TypeScript.
This follows referenced types, but `any` can hide differences. Sheets and BigQuery deliberately use
`unknown` for cells so callers narrow values before use. Uploads use the Fetch media
type. Inline object fields can differ in nullability. Additional names come from the
[pinned Discovery snapshots](coverage.md).

These field checks exclude method overloads and class behavior. See [migration checks](compatibility.md)
for consumer examples compiled against both clients.

| Namespace             | Export names | Schema fields |       Exact |      Mutual | Parameter fields |     Exact |    Mutual |
| --------------------- | -----------: | ------------: | ----------: | ----------: | ---------------: | --------: | --------: |
| admin_datatransfer_v1 |      15 / 15 |       26 / 26 |     26 / 26 |     26 / 26 |          12 / 12 |   12 / 12 |   12 / 12 |
| admin_directory_v1    |    273 / 273 |     591 / 591 |   559 / 591 |   570 / 591 |        332 / 332 | 332 / 332 | 321 / 332 |
| admin_reports_v1      |      40 / 40 |     105 / 105 |    99 / 105 |    97 / 105 |          54 / 54 |   54 / 54 |   54 / 54 |
| bigquery_v2           |    290 / 290 |   1249 / 1249 | 1225 / 1249 | 1201 / 1249 |        178 / 178 | 177 / 178 | 168 / 178 |
| calendar_v3           |      87 / 87 |     215 / 215 |   203 / 215 |   202 / 215 |        173 / 173 | 173 / 173 | 163 / 173 |
| chat_v1               |    268 / 268 |     613 / 613 |   612 / 613 |   613 / 613 |        142 / 142 | 141 / 142 | 141 / 142 |
| classroom_v1          |    216 / 216 |     308 / 308 |   308 / 308 |   308 / 308 |        361 / 361 | 361 / 361 | 361 / 361 |
| docs_v1               |    208 / 208 |     813 / 813 |   813 / 813 |   813 / 813 |            7 / 7 |     7 / 7 |     7 / 7 |
| drive_v3              |    134 / 134 |     357 / 357 |   335 / 357 |   329 / 357 |        264 / 264 | 262 / 264 | 251 / 264 |
| driveactivity_v2      |      70 / 70 |     149 / 149 |   149 / 149 |   149 / 149 |            1 / 1 |     1 / 1 |     1 / 1 |
| forms_v1              |      79 / 79 |     161 / 161 |   161 / 161 |   161 / 161 |          21 / 21 |   21 / 21 |   21 / 21 |
| gmail_v1              |    153 / 153 |     175 / 175 |   175 / 175 |   175 / 175 |        197 / 197 | 191 / 197 | 191 / 197 |
| meet_v2               |      71 / 71 |       98 / 98 |     98 / 98 |     98 / 98 |          49 / 49 |   49 / 49 |   49 / 49 |
| oauth2_v2             |      10 / 10 |       18 / 18 |     18 / 18 |     18 / 18 |            2 / 2 |     2 / 2 |     2 / 2 |
| people_v1             |    103 / 103 |     282 / 282 |   281 / 282 |   282 / 282 |          79 / 79 |   79 / 79 |   79 / 79 |
| sheets_v4             |    296 / 296 |     998 / 998 |   996 / 998 |   998 / 998 |          55 / 55 |   55 / 55 |   55 / 55 |
| slides_v1             |    164 / 164 |     533 / 533 |   533 / 533 |   533 / 533 |          12 / 12 |   12 / 12 |   12 / 12 |
| tasks_v1              |      25 / 25 |       38 / 38 |     37 / 38 |     36 / 38 |          41 / 41 |   41 / 41 |   38 / 41 |
| youtube_v3            |    329 / 329 |   1040 / 1040 | 1039 / 1040 | 1037 / 1040 |        359 / 360 | 351 / 359 | 350 / 359 |

## Runtime exports

Each pair shows googleapis 191.0.0 / Fetch. Type-only names include schemas, parameters
and options. Runtime values include the service constructor and the resource constructors.
The check compares declared values with actual exports and verifies every official value
exists in Fetch. For both clients it checks factory instances, constructs each resource
directly and checks that nested resources share the service context.

| Namespace             | Type only | Runtime values | Resource constructors |
| --------------------- | --------: | -------------: | --------------------: |
| admin_datatransfer_v1 |   12 / 12 |          3 / 3 |                 2 / 2 |
| admin_directory_v1    | 240 / 240 |        33 / 33 |               32 / 32 |
| admin_reports_v1      |   34 / 34 |          6 / 6 |                 5 / 5 |
| bigquery_v2           | 281 / 283 |          9 / 9 |                 8 / 8 |
| calendar_v3           |   78 / 78 |          9 / 9 |                 8 / 8 |
| chat_v1               | 251 / 272 |        17 / 19 |               16 / 18 |
| classroom_v1          | 191 / 191 |        25 / 25 |               24 / 24 |
| docs_v1               | 206 / 206 |          2 / 2 |                 1 / 1 |
| drive_v3              | 119 / 119 |        15 / 15 |               14 / 14 |
| driveactivity_v2      |   68 / 68 |          2 / 2 |                 1 / 1 |
| forms_v1              |   75 / 75 |          4 / 4 |                 3 / 3 |
| gmail_v1              | 136 / 136 |        17 / 17 |               16 / 16 |
| meet_v2               |   61 / 61 |        10 / 10 |                 9 / 9 |
| oauth2_v2             |     6 / 6 |          4 / 4 |                 3 / 3 |
| people_v1             |   97 / 97 |          6 / 6 |                 5 / 5 |
| sheets_v4             | 291 / 294 |          5 / 5 |                 4 / 4 |
| slides_v1             | 161 / 161 |          3 / 3 |                 2 / 2 |
| tasks_v1              |   22 / 24 |          3 / 3 |                 2 / 2 |
| youtube_v3            | 293 / 293 |        36 / 36 |               35 / 35 |

Additional Fetch values from Discovery: `chat_v1.Resource$Spaces$Streammessages`, `chat_v1.Resource$Spaces$Threads`.

See the [shared consumer checks](compatibility.md#shared-tests) for calls, overloads and limitations.

## Differences (googleapis to Fetch)

```text
admin_directory_v1.Schema$Aliases.aliases    ?: any[] | null -> ?: unknown[] | null
admin_directory_v1.Schema$CalendarResource.featureInstances    ?: any | null -> ?: unknown
admin_directory_v1.Schema$ChromeOsDevice.activeTimeRanges [Fetch to Google fails]    ?: Array<{
    activeTime?: number;
    date?: string;
}> | null -> ?: {
    "activeTime"?: number | null;
    "date"?: string | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.cpuInfo [Fetch to Google fails]    ?: Array<{
    architecture?: string;
    logicalCpus?: Array<{
        cStates?: Array<{
            displayName?: string;
            sessionDuration?: string;
        }>;
        currentScalingFrequencyKhz?: number;
        idleDuration?: string;
        maxScalingFrequencyKhz?: number;
    }>;
    maxClockSpeedKhz?: number;
    model?: string;
}> | null -> ?: {
    "architecture"?: string | null;
    "logicalCpus"?: {
        "cStates"?: {
            "displayName"?: string | null;
            "sessionDuration"?: string | null;
        }[] | null;
        "currentScalingFrequencyKhz"?: number | null;
        "idleDuration"?: string | null;
        "maxScalingFrequencyKhz"?: number | null;
    }[] | null;
    "maxClockSpeedKhz"?: number | null;
    "model"?: string | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.cpuStatusReports [Fetch to Google fails]    ?: Array<{
    cpuTemperatureInfo?: Array<{
        label?: string;
        temperature?: number;
    }>;
    cpuUtilizationPercentageInfo?: number[];
    reportTime?: string;
}> | null -> ?: {
    "cpuTemperatureInfo"?: {
        "label"?: string | null;
        "temperature"?: number | null;
    }[] | null;
    "cpuUtilizationPercentageInfo"?: number[] | null;
    "reportTime"?: string | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.deviceFiles [Fetch to Google fails]    ?: Array<{
    createTime?: string;
    downloadUrl?: string;
    name?: string;
    type?: string;
}> | null -> ?: {
    "createTime"?: string | null;
    "downloadUrl"?: string | null;
    "name"?: string | null;
    "type"?: string | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.diskVolumeReports [Fetch to Google fails]    ?: Array<{
    volumeInfo?: Array<{
        storageFree?: string;
        storageTotal?: string;
        volumeId?: string;
    }>;
}> | null -> ?: {
    "volumeInfo"?: {
        "storageFree"?: string | null;
        "storageTotal"?: string | null;
        "volumeId"?: string | null;
    }[] | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.lastKnownNetwork [Fetch to Google fails]    ?: Array<{
    ipAddress?: string;
    wanIpAddress?: string;
}> | null -> ?: {
    "ipAddress"?: string | null;
    "wanIpAddress"?: string | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.recentUsers [Fetch to Google fails]    ?: Array<{
    email?: string;
    type?: string;
}> | null -> ?: {
    "email"?: string | null;
    "type"?: string | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.screenshotFiles [Fetch to Google fails]    ?: Array<{
    createTime?: string;
    downloadUrl?: string;
    name?: string;
    type?: string;
}> | null -> ?: {
    "createTime"?: string | null;
    "downloadUrl"?: string | null;
    "name"?: string | null;
    "type"?: string | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.systemRamFreeReports [Fetch to Google fails]    ?: Array<{
    reportTime?: string;
    systemRamFreeInfo?: string[];
}> | null -> ?: {
    "reportTime"?: string | null;
    "systemRamFreeInfo"?: string[] | null;
}[] | null
admin_directory_v1.Schema$ChromeOsDevice.tpmVersionInfo [Fetch to Google fails]    ?: {
    family?: string;
    firmwareVersion?: string;
    manufacturer?: string;
    specLevel?: string;
    tpmModel?: string;
    vendorSpecific?: string;
} | null -> ?: {
    "family"?: string | null;
    "firmwareVersion"?: string | null;
    "manufacturer"?: string | null;
    "specLevel"?: string | null;
    "tpmModel"?: string | null;
    "vendorSpecific"?: string | null;
} | null
admin_directory_v1.Schema$ChromeOsDevices.chromeosdevices [Fetch to Google fails]    ?: Schema$ChromeOsDevice[] -> ?: Schema$ChromeOsDevice[]
admin_directory_v1.Schema$MobileDevice.applications [Fetch to Google fails]    ?: Array<{
    displayName?: string;
    packageName?: string;
    permission?: string[];
    versionCode?: number;
    versionName?: string;
}> | null -> ?: {
    "displayName"?: string | null;
    "packageName"?: string | null;
    "permission"?: string[] | null;
    "versionCode"?: number | null;
    "versionName"?: string | null;
}[] | null
admin_directory_v1.Schema$MobileDevices.mobiledevices [Fetch to Google fails]    ?: Schema$MobileDevice[] -> ?: Schema$MobileDevice[]
admin_directory_v1.Schema$Role.rolePrivileges [Fetch to Google fails]    ?: Array<{
    privilegeName?: string;
    serviceId?: string;
}> | null -> ?: {
    "privilegeName"?: string | null;
    "serviceId"?: string | null;
}[] | null
admin_directory_v1.Schema$Roles.items [Fetch to Google fails]    ?: Schema$Role[] -> ?: Schema$Role[]
admin_directory_v1.Schema$Schema.fields [Fetch to Google fails]    ?: Schema$SchemaFieldSpec[] -> ?: Schema$SchemaFieldSpec[]
admin_directory_v1.Schema$SchemaFieldSpec.numericIndexingSpec [Fetch to Google fails]    ?: {
    maxValue?: number;
    minValue?: number;
} | null -> ?: {
    "maxValue"?: number | null;
    "minValue"?: number | null;
} | null
admin_directory_v1.Schema$Schemas.schemas [Fetch to Google fails]    ?: Schema$Schema[] -> ?: Schema$Schema[]
admin_directory_v1.Schema$Status.details    ?: Array<{
    [key: string]: any;
}> | null -> ?: {
    [key: string]: unknown;
}[] | null
admin_directory_v1.Schema$User.addresses    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.customSchemas [Google to Fetch fails]    ?: {
    [key: string]: Schema$UserCustomProperties;
} | null -> ?: {
    [key: string]: Schema$UserCustomProperties;
} | null
admin_directory_v1.Schema$User.emails    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.externalIds    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.gender    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.ims    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.keywords    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.languages    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.locations    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.notes    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.organizations    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.phones    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.posixAccounts    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.relations    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.sshPublicKeys    ?: any | null -> ?: unknown
admin_directory_v1.Schema$User.websites    ?: any | null -> ?: unknown
admin_directory_v1.Schema$UserCustomProperties.[string]    absent -> : unknown
admin_directory_v1.Schema$UserEmail.public_key_encryption_certificates [Fetch to Google fails]    ?: {
    certificate?: string;
    is_default?: boolean;
    state?: string;
} | null -> ?: {
    "certificate"?: string | null;
    "is_default"?: boolean | null;
    "state"?: string | null;
} | null
admin_directory_v1.Schema$Users.users [Google to Fetch fails]    ?: Schema$User[] -> ?: Schema$User[]
admin_directory_v1.Params$Resource$Chromeosdevices$Patch.requestBody [Fetch to Google fails]    ?: Schema$ChromeOsDevice -> ?: Schema$ChromeOsDevice
admin_directory_v1.Params$Resource$Chromeosdevices$Update.requestBody [Fetch to Google fails]    ?: Schema$ChromeOsDevice -> ?: Schema$ChromeOsDevice
admin_directory_v1.Params$Resource$Roles$Insert.requestBody [Fetch to Google fails]    ?: Schema$Role -> ?: Schema$Role
admin_directory_v1.Params$Resource$Roles$Patch.requestBody [Fetch to Google fails]    ?: Schema$Role -> ?: Schema$Role
admin_directory_v1.Params$Resource$Roles$Update.requestBody [Fetch to Google fails]    ?: Schema$Role -> ?: Schema$Role
admin_directory_v1.Params$Resource$Schemas$Insert.requestBody [Fetch to Google fails]    ?: Schema$Schema -> ?: Schema$Schema
admin_directory_v1.Params$Resource$Schemas$Patch.requestBody [Fetch to Google fails]    ?: Schema$Schema -> ?: Schema$Schema
admin_directory_v1.Params$Resource$Schemas$Update.requestBody [Fetch to Google fails]    ?: Schema$Schema -> ?: Schema$Schema
admin_directory_v1.Params$Resource$Users$Insert.requestBody [Google to Fetch fails]    ?: Schema$User -> ?: Schema$User
admin_directory_v1.Params$Resource$Users$Patch.requestBody [Google to Fetch fails]    ?: Schema$User -> ?: Schema$User
admin_directory_v1.Params$Resource$Users$Update.requestBody [Google to Fetch fails]    ?: Schema$User -> ?: Schema$User
admin_reports_v1.Schema$Activities.items [Fetch to Google fails]    ?: Schema$Activity[] -> ?: Schema$Activity[]
admin_reports_v1.Schema$Activity.actor [Fetch to Google fails]    ?: {
    agentAttributionInfo?: Schema$AgentAttributionInfo;
    applicationInfo?: {
        applicationName?: string;
        impersonation?: boolean;
        oauthClientId?: string;
    };
    callerType?: string;
    email?: string;
    key?: string;
    profileId?: string;
} | null -> ?: {
    "agentAttributionInfo"?: Schema$AgentAttributionInfo;
    "applicationInfo"?: {
        "applicationName"?: string | null;
        "impersonation"?: boolean | null;
        "oauthClientId"?: string | null;
    } | null;
    "callerType"?: string | null;
    "email"?: string | null;
    "key"?: string | null;
    "profileId"?: string | null;
} | null
admin_reports_v1.Schema$Activity.events [Fetch to Google fails]    ?: Array<{
    name?: string;
    parameters?: Array<{
        boolValue?: boolean;
        intValue?: string;
        messageValue?: {
            parameter?: Schema$NestedParameter[];
        };
        multiIntValue?: string[];
        multiMessageValue?: Array<{
            parameter?: Schema$NestedParameter[];
        }>;
        multiValue?: string[];
        name?: string;
        value?: string;
    }>;
    resourceIds?: string[];
    sensitiveParameters?: Array<{
        boolValue?: boolean;
        intValue?: string;
        messageValue?: {
            parameter?: Schema$NestedParameter[];
        };
        multiIntValue?: string[];
        multiMessageValue?: Array<{
            parameter?: Schema$NestedParameter[];
        }>;
        multiValue?: string[];
        name?: string;
        value?: string;
    }>;
    status?: Schema$ActivityEventsStatus;
    type?: string;
}> | null -> ?: {
    "name"?: string | null;
    "parameters"?: {
        "boolValue"?: boolean | null;
        "intValue"?: string | null;
        "messageValue"?: {
            "parameter"?: Schema$NestedParameter[];
        } | null;
        "multiIntValue"?: string[] | null;
        "multiMessageValue"?: {
            "parameter"?: Schema$NestedParameter[];
        }[] | null;
        "multiValue"?: string[] | null;
        "name"?: string | null;
        "value"?: string | null;
    }[] | null;
    "resourceIds"?: string[] | null;
    "sensitiveParameters"?: {
        "boolValue"?: boolean | null;
        "intValue"?: string | null;
        "messageValue"?: {
            "parameter"?: Schema$NestedParameter[];
        } | null;
        "multiIntValue"?: string[] | null;
        "multiMessageValue"?: {
            "parameter"?: Schema$NestedParameter[];
        }[] | null;
        "multiValue"?: string[] | null;
        "name"?: string | null;
        "value"?: string | null;
    }[] | null;
    "status"?: Schema$ActivityEventsStatus;
    "type"?: string | null;
}[] | null
admin_reports_v1.Schema$Activity.id [Fetch to Google fails]    ?: {
    applicationName?: string;
    customerId?: string;
    time?: string;
    uniqueQualifier?: string;
} | null -> ?: {
    "applicationName"?: string | null;
    "customerId"?: string | null;
    "time"?: string | null;
    "uniqueQualifier"?: string | null;
} | null
admin_reports_v1.Schema$UsageReport.entity [Fetch to Google fails]    ?: {
    customerId?: string;
    entityId?: string;
    profileId?: string;
    type?: string;
    userEmail?: string;
} | null -> ?: {
    "customerId"?: string | null;
    "entityId"?: string | null;
    "profileId"?: string | null;
    "type"?: string | null;
    "userEmail"?: string | null;
} | null
admin_reports_v1.Schema$UsageReport.parameters [Fetch to Google fails]    ?: Array<{
    boolValue?: boolean;
    datetimeValue?: string;
    intValue?: string;
    msgValue?: Array<{
        [key: string]: any;
    }>;
    name?: string;
    stringValue?: string;
}> | null -> ?: {
    "boolValue"?: boolean | null;
    "datetimeValue"?: string | null;
    "intValue"?: string | null;
    "msgValue"?: {
        [key: string]: unknown;
    }[] | null;
    "name"?: string | null;
    "stringValue"?: string | null;
}[] | null
admin_reports_v1.Schema$UsageReports.usageReports [Fetch to Google fails]    ?: Schema$UsageReport[] -> ?: Schema$UsageReport[]
admin_reports_v1.Schema$UsageReports.warnings [Fetch to Google fails]    ?: Array<{
    code?: string;
    data?: Array<{
        key?: string;
        value?: string;
    }>;
    message?: string;
}> | null -> ?: {
    "code"?: string | null;
    "data"?: {
        "key"?: string | null;
        "value"?: string | null;
    }[] | null;
    "message"?: string | null;
}[] | null
bigquery_v2.Schema$EndpointGenAiStats    absent -> present
bigquery_v2.Schema$ModalityTokenCount    absent -> present
bigquery_v2.Schema$BigLakeConfiguration.tableFormatVersion    absent -> ?: string | null
bigquery_v2.Schema$BqmlTrainingRun.trainingOptions [Fetch to Google fails]    ?: {
    earlyStop?: boolean;
    l1Reg?: number;
    l2Reg?: number;
    learnRate?: number;
    learnRateStrategy?: string;
    lineSearchInitLearnRate?: number;
    maxIteration?: string;
    minRelProgress?: number;
    warmStart?: boolean;
} | null -> ?: {
    "earlyStop"?: boolean | null;
    "l1Reg"?: number | null;
    "l2Reg"?: number | null;
    "learnRate"?: number | null;
    "learnRateStrategy"?: string | null;
    "lineSearchInitLearnRate"?: number | null;
    "maxIteration"?: string | null;
    "minRelProgress"?: number | null;
    "warmStart"?: boolean | null;
} | null
bigquery_v2.Schema$Dataset.access [Fetch to Google fails]    ?: Array<{
    condition?: Schema$Expr;
    dataset?: Schema$DatasetAccessEntry;
    domain?: string;
    groupByEmail?: string;
    iamMember?: string;
    role?: string;
    routine?: Schema$RoutineReference;
    specialGroup?: string;
    userByEmail?: string;
    view?: Schema$TableReference;
}> | null -> ?: {
    "condition"?: Schema$Expr;
    "dataset"?: Schema$DatasetAccessEntry;
    "domain"?: string | null;
    "groupByEmail"?: string | null;
    "iamMember"?: string | null;
    "role"?: string | null;
    "routine"?: Schema$RoutineReference;
    "specialGroup"?: string | null;
    "userByEmail"?: string | null;
    "view"?: Schema$TableReference;
}[] | null
bigquery_v2.Schema$Dataset.tags [Fetch to Google fails]    ?: Array<{
    tagKey?: string;
    tagValue?: string;
}> | null -> ?: {
    "tagKey"?: string | null;
    "tagValue"?: string | null;
}[] | null
bigquery_v2.Schema$DatasetList.datasets [Fetch to Google fails]    ?: Array<{
    catalogSource?: string;
    datasetReference?: Schema$DatasetReference;
    externalDatasetReference?: Schema$ExternalDatasetReference;
    friendlyName?: string;
    id?: string;
    kind?: string;
    labels?: {
        [key: string]: string;
    };
    location?: string;
    type?: string;
}> | null -> ?: {
    "catalogSource"?: string | null;
    "datasetReference"?: Schema$DatasetReference;
    "externalDatasetReference"?: Schema$ExternalDatasetReference;
    "friendlyName"?: string | null;
    "id"?: string | null;
    "kind"?: string | null;
    "labels"?: {
        [key: string]: string;
    } | null;
    "location"?: string | null;
    "type"?: string | null;
}[] | null
bigquery_v2.Schema$EndpointGenAiStats.cacheTokensDetails    absent -> ?: Schema$ModalityTokenCount[]
bigquery_v2.Schema$EndpointGenAiStats.candidatesTokensDetails    absent -> ?: Schema$ModalityTokenCount[]
bigquery_v2.Schema$EndpointGenAiStats.endpoint    absent -> ?: string | null
bigquery_v2.Schema$EndpointGenAiStats.promptTokensDetails    absent -> ?: Schema$ModalityTokenCount[]
bigquery_v2.Schema$EndpointGenAiStats.thoughtsTokenCount    absent -> ?: string | null
bigquery_v2.Schema$EndpointGenAiStats.trafficType    absent -> ?: string | null
bigquery_v2.Schema$ExternalDataConfiguration.schema [Fetch to Google fails]    ?: Schema$TableSchema -> ?: Schema$TableSchema
bigquery_v2.Schema$GenAiStats.endpointStats    absent -> ?: Schema$EndpointGenAiStats[]
bigquery_v2.Schema$GetQueryResultsResponse.schema [Fetch to Google fails]    ?: Schema$TableSchema -> ?: Schema$TableSchema
bigquery_v2.Schema$Job.configuration [Fetch to Google fails]    ?: Schema$JobConfiguration -> ?: Schema$JobConfiguration
bigquery_v2.Schema$Job.statistics [Fetch to Google fails]    ?: Schema$JobStatistics -> ?: Schema$JobStatistics
bigquery_v2.Schema$JobCancelResponse.job [Fetch to Google fails]    ?: Schema$Job -> ?: Schema$Job
bigquery_v2.Schema$JobConfiguration.load [Fetch to Google fails]    ?: Schema$JobConfigurationLoad -> ?: Schema$JobConfigurationLoad
bigquery_v2.Schema$JobConfiguration.query [Fetch to Google fails]    ?: Schema$JobConfigurationQuery -> ?: Schema$JobConfigurationQuery
bigquery_v2.Schema$JobConfigurationLoad.rangePartitioning [Fetch to Google fails]    ?: Schema$RangePartitioning -> ?: Schema$RangePartitioning
bigquery_v2.Schema$JobConfigurationLoad.schema [Fetch to Google fails]    ?: Schema$TableSchema -> ?: Schema$TableSchema
bigquery_v2.Schema$JobConfigurationQuery.queryParameters [Fetch to Google fails]    ?: Schema$QueryParameter[] -> ?: Schema$QueryParameter[]
bigquery_v2.Schema$JobConfigurationQuery.rangePartitioning [Fetch to Google fails]    ?: Schema$RangePartitioning -> ?: Schema$RangePartitioning
bigquery_v2.Schema$JobConfigurationQuery.tableDefinitions [Fetch to Google fails]    ?: {
    [key: string]: Schema$ExternalDataConfiguration;
} | null -> ?: {
    [key: string]: Schema$ExternalDataConfiguration;
} | null
bigquery_v2.Schema$JobConfigurationTableCopy.recoverFromFailsafeStorage    absent -> ?: boolean | null
bigquery_v2.Schema$JobList.jobs [Fetch to Google fails]    ?: Array<{
    configuration?: Schema$JobConfiguration;
    errorResult?: Schema$ErrorProto;
    id?: string;
    jobReference?: Schema$JobReference;
    kind?: string;
    principal_subject?: string;
    state?: string;
    statistics?: Schema$JobStatistics;
    status?: Schema$JobStatus;
    user_email?: string;
}> | null -> ?: {
    "configuration"?: Schema$JobConfiguration;
    "errorResult"?: Schema$ErrorProto;
    "id"?: string | null;
    "jobReference"?: Schema$JobReference;
    "kind"?: string | null;
    "principal_subject"?: string | null;
    "state"?: string | null;
    "statistics"?: Schema$JobStatistics;
    "status"?: Schema$JobStatus;
    "user_email"?: string | null;
}[] | null
bigquery_v2.Schema$JobStatistics.query [Fetch to Google fails]    ?: Schema$JobStatistics2 -> ?: Schema$JobStatistics2
bigquery_v2.Schema$JobStatistics.reservationUsage [Fetch to Google fails]    ?: Array<{
    name?: string;
    slotMs?: string;
}> | null -> ?: {
    "name"?: string | null;
    "slotMs"?: string | null;
}[] | null
bigquery_v2.Schema$JobStatistics2.reservationUsage [Fetch to Google fails]    ?: Array<{
    name?: string;
    slotMs?: string;
}> | null -> ?: {
    "name"?: string | null;
    "slotMs"?: string | null;
}[] | null
bigquery_v2.Schema$JobStatistics2.schema [Fetch to Google fails]    ?: Schema$TableSchema -> ?: Schema$TableSchema
bigquery_v2.Schema$JobStatistics2.undeclaredQueryParameters [Fetch to Google fails]    ?: Schema$QueryParameter[] -> ?: Schema$QueryParameter[]
bigquery_v2.Schema$JsonObject.[string]    absent -> : Schema$JsonValue
bigquery_v2.Schema$ModalityTokenCount.modality    absent -> ?: string | null
bigquery_v2.Schema$ModalityTokenCount.tokenCount    absent -> ?: string | null
bigquery_v2.Schema$ModelDefinition.modelOptions [Fetch to Google fails]    ?: {
    labels?: string[];
    lossType?: string;
    modelType?: string;
} | null -> ?: {
    "labels"?: string[] | null;
    "lossType"?: string | null;
    "modelType"?: string | null;
} | null
bigquery_v2.Schema$ModelDefinition.trainingRuns [Fetch to Google fails]    ?: Schema$BqmlTrainingRun[] -> ?: Schema$BqmlTrainingRun[]
bigquery_v2.Schema$ProjectList.projects [Fetch to Google fails]    ?: Array<{
    friendlyName?: string;
    id?: string;
    kind?: string;
    numericId?: string;
    projectReference?: Schema$ProjectReference;
}> | null -> ?: {
    "friendlyName"?: string | null;
    "id"?: string | null;
    "kind"?: string | null;
    "numericId"?: string | null;
    "projectReference"?: Schema$ProjectReference;
}[] | null
bigquery_v2.Schema$QueryInfo.optimizationDetails    ?: {
    [key: string]: any;
} | null -> ?: {
    [key: string]: unknown;
} | null
bigquery_v2.Schema$QueryParameter.parameterType [Fetch to Google fails]    ?: Schema$QueryParameterType -> ?: Schema$QueryParameterType
bigquery_v2.Schema$QueryParameterType.arrayType [Fetch to Google fails]    ?: Schema$QueryParameterType -> ?: Schema$QueryParameterType
bigquery_v2.Schema$QueryParameterType.rangeElementType [Fetch to Google fails]    ?: Schema$QueryParameterType -> ?: Schema$QueryParameterType
bigquery_v2.Schema$QueryParameterType.structTypes [Fetch to Google fails]    ?: Array<{
    description?: string;
    name?: string;
    type?: Schema$QueryParameterType;
}> | null -> ?: {
    "description"?: string | null;
    "name"?: string | null;
    "type"?: Schema$QueryParameterType;
}[] | null
bigquery_v2.Schema$QueryRequest.queryParameters [Fetch to Google fails]    ?: Schema$QueryParameter[] -> ?: Schema$QueryParameter[]
bigquery_v2.Schema$QueryResponse.schema [Fetch to Google fails]    ?: Schema$TableSchema -> ?: Schema$TableSchema
bigquery_v2.Schema$RangePartitioning.range [Fetch to Google fails]    ?: {
    end?: string;
    interval?: string;
    start?: string;
} | null -> ?: {
    "end"?: string | null;
    "interval"?: string | null;
    "start"?: string | null;
} | null
bigquery_v2.Schema$SecureContext.secureParameterEntries    ?: {
    [key: string]: any;
} | null -> ?: {
    [key: string]: unknown;
} | null
bigquery_v2.Schema$SystemVariables.values    ?: {
    [key: string]: any;
} | null -> ?: {
    [key: string]: unknown;
} | null
bigquery_v2.Schema$Table.externalDataConfiguration [Fetch to Google fails]    ?: Schema$ExternalDataConfiguration -> ?: Schema$ExternalDataConfiguration
bigquery_v2.Schema$Table.model [Fetch to Google fails]    ?: Schema$ModelDefinition -> ?: Schema$ModelDefinition
bigquery_v2.Schema$Table.rangePartitioning [Fetch to Google fails]    ?: Schema$RangePartitioning -> ?: Schema$RangePartitioning
bigquery_v2.Schema$Table.schema [Fetch to Google fails]    ?: Schema$TableSchema -> ?: Schema$TableSchema
bigquery_v2.Schema$Table.tableConstraints [Fetch to Google fails]    ?: Schema$TableConstraints -> ?: Schema$TableConstraints
bigquery_v2.Schema$TableCell.v    ?: any | null -> ?: unknown
bigquery_v2.Schema$TableConstraints.foreignKeys [Fetch to Google fails]    ?: Array<{
    columnReferences?: Array<{
        referencedColumn?: string;
        referencingColumn?: string;
    }>;
    name?: string;
    referencedTable?: {
        datasetId?: string;
        projectId?: string;
        tableId?: string;
    };
}> | null -> ?: {
    "columnReferences"?: {
        "referencedColumn"?: string | null;
        "referencingColumn"?: string | null;
    }[] | null;
    "name"?: string | null;
    "referencedTable"?: {
        "datasetId"?: string | null;
        "projectId"?: string | null;
        "tableId"?: string | null;
    } | null;
}[] | null
bigquery_v2.Schema$TableConstraints.primaryKey [Fetch to Google fails]    ?: {
    columns?: string[];
} | null -> ?: {
    "columns"?: string[] | null;
} | null
bigquery_v2.Schema$TableDataInsertAllRequest.rows [Google to Fetch fails] [Fetch to Google fails]    ?: Array<{
    insertId?: string;
    json?: Schema$JsonObject;
}> | null -> ?: {
    "insertId"?: string | null;
    "json"?: Schema$JsonObject;
}[] | null
bigquery_v2.Schema$TableDataInsertAllResponse.insertErrors [Fetch to Google fails]    ?: Array<{
    errors?: Schema$ErrorProto[];
    index?: number;
}> | null -> ?: {
    "errors"?: Schema$ErrorProto[];
    "index"?: number | null;
}[] | null
bigquery_v2.Schema$TableFieldSchema.categories [Fetch to Google fails]    ?: {
    names?: string[];
} | null -> ?: {
    "names"?: string[] | null;
} | null
bigquery_v2.Schema$TableFieldSchema.dataGovernanceTagsInfo [Fetch to Google fails]    ?: {
    dataGovernanceTags?: {
        [key: string]: string;
    };
} | null -> ?: {
    "dataGovernanceTags"?: {
        [key: string]: string;
    } | null;
} | null
bigquery_v2.Schema$TableFieldSchema.fields [Fetch to Google fails]    ?: Schema$TableFieldSchema[] -> ?: Schema$TableFieldSchema[]
bigquery_v2.Schema$TableFieldSchema.policyTags [Fetch to Google fails]    ?: {
    names?: string[];
} | null -> ?: {
    "names"?: string[] | null;
} | null
bigquery_v2.Schema$TableFieldSchema.rangeElementType [Fetch to Google fails]    ?: {
    type?: string;
} | null -> ?: {
    "type"?: string | null;
} | null
bigquery_v2.Schema$TableList.tables [Fetch to Google fails]    ?: Array<{
    clustering?: Schema$Clustering;
    creationTime?: string;
    expirationTime?: string;
    friendlyName?: string;
    id?: string;
    kind?: string;
    labels?: {
        [key: string]: string;
    };
    rangePartitioning?: Schema$RangePartitioning;
    requirePartitionFilter?: boolean;
    tableReference?: Schema$TableReference;
    timePartitioning?: Schema$TimePartitioning;
    type?: string;
    view?: {
        privacyPolicy?: Schema$PrivacyPolicy;
        useLegacySql?: boolean;
    };
}> | null -> ?: {
    "clustering"?: Schema$Clustering;
    "creationTime"?: string | null;
    "expirationTime"?: string | null;
    "friendlyName"?: string | null;
    "id"?: string | null;
    "kind"?: string | null;
    "labels"?: {
        [key: string]: string;
    } | null;
    "rangePartitioning"?: Schema$RangePartitioning;
    "requirePartitionFilter"?: boolean | null;
    "tableReference"?: Schema$TableReference;
    "timePartitioning"?: Schema$TimePartitioning;
    "type"?: string | null;
    "view"?: {
        "privacyPolicy"?: Schema$PrivacyPolicy;
        "useLegacySql"?: boolean | null;
    } | null;
}[] | null
bigquery_v2.Schema$TableSchema.fields [Fetch to Google fails]    ?: Schema$TableFieldSchema[] -> ?: Schema$TableFieldSchema[]
bigquery_v2.Params$Resource$Datasets$Insert.requestBody [Fetch to Google fails]    ?: Schema$Dataset -> ?: Schema$Dataset
bigquery_v2.Params$Resource$Datasets$Patch.requestBody [Fetch to Google fails]    ?: Schema$Dataset -> ?: Schema$Dataset
bigquery_v2.Params$Resource$Datasets$Update.requestBody [Fetch to Google fails]    ?: Schema$Dataset -> ?: Schema$Dataset
bigquery_v2.Params$Resource$Jobs$Insert.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
bigquery_v2.Params$Resource$Jobs$Insert.requestBody [Fetch to Google fails]    ?: Schema$Job -> ?: Schema$Job
bigquery_v2.Params$Resource$Jobs$Query.requestBody [Fetch to Google fails]    ?: Schema$QueryRequest -> ?: Schema$QueryRequest
bigquery_v2.Params$Resource$Tabledata$Insertall.requestBody [Google to Fetch fails] [Fetch to Google fails]    ?: Schema$TableDataInsertAllRequest -> ?: Schema$TableDataInsertAllRequest
bigquery_v2.Params$Resource$Tables$Insert.requestBody [Fetch to Google fails]    ?: Schema$Table -> ?: Schema$Table
bigquery_v2.Params$Resource$Tables$Patch.requestBody [Fetch to Google fails]    ?: Schema$Table -> ?: Schema$Table
bigquery_v2.Params$Resource$Tables$Update.requestBody [Fetch to Google fails]    ?: Schema$Table -> ?: Schema$Table
calendar_v3.Schema$Acl.items [Fetch to Google fails]    ?: Schema$AclRule[] -> ?: Schema$AclRule[]
calendar_v3.Schema$AclRule.scope [Fetch to Google fails]    ?: {
    type?: string;
    value?: string;
} | null -> ?: {
    "type"?: string | null;
    "value"?: string | null;
} | null
calendar_v3.Schema$Calendar.workingHours [Fetch to Google fails]    ?: {
    availableTimes?: Array<{
        dayOfWeek?: string;
        periodEnd?: number;
        periodStart?: number;
    }>;
    workingHoursEnabled?: boolean;
} | null -> ?: {
    "availableTimes"?: {
        "dayOfWeek"?: string | null;
        "periodEnd"?: number | null;
        "periodStart"?: number | null;
    }[] | null;
    "workingHoursEnabled"?: boolean | null;
} | null
calendar_v3.Schema$CalendarListEntry.notificationSettings    ?: {
    notifications?: Schema$CalendarNotification[];
} | null -> ?: {
    "notifications"?: Schema$CalendarNotification[];
} | null
calendar_v3.Schema$Event.creator [Fetch to Google fails]    ?: {
    displayName?: string;
    email?: string;
    id?: string;
    self?: boolean;
} | null -> ?: {
    "displayName"?: string | null;
    "email"?: string | null;
    "id"?: string | null;
    "self"?: boolean | null;
} | null
calendar_v3.Schema$Event.extendedProperties [Fetch to Google fails]    ?: {
    private?: {
        [key: string]: string;
    };
    shared?: {
        [key: string]: string;
    };
} | null -> ?: {
    "private"?: {
        [key: string]: string;
    } | null;
    "shared"?: {
        [key: string]: string;
    } | null;
} | null
calendar_v3.Schema$Event.gadget [Fetch to Google fails]    ?: {
    display?: string;
    height?: number;
    iconLink?: string;
    link?: string;
    preferences?: {
        [key: string]: string;
    };
    title?: string;
    type?: string;
    width?: number;
} | null -> ?: {
    "display"?: string | null;
    "height"?: number | null;
    "iconLink"?: string | null;
    "link"?: string | null;
    "preferences"?: {
        [key: string]: string;
    } | null;
    "title"?: string | null;
    "type"?: string | null;
    "width"?: number | null;
} | null
calendar_v3.Schema$Event.organizer [Fetch to Google fails]    ?: {
    displayName?: string;
    email?: string;
    id?: string;
    self?: boolean;
} | null -> ?: {
    "displayName"?: string | null;
    "email"?: string | null;
    "id"?: string | null;
    "self"?: boolean | null;
} | null
calendar_v3.Schema$Event.reminders [Fetch to Google fails]    ?: {
    overrides?: Schema$EventReminder[];
    useDefault?: boolean;
} | null -> ?: {
    "overrides"?: Schema$EventReminder[];
    "useDefault"?: boolean | null;
} | null
calendar_v3.Schema$Event.source [Fetch to Google fails]    ?: {
    title?: string;
    url?: string;
} | null -> ?: {
    "title"?: string | null;
    "url"?: string | null;
} | null
calendar_v3.Schema$Event.workingLocationProperties [Fetch to Google fails]    ?: Schema$EventWorkingLocationProperties -> ?: Schema$EventWorkingLocationProperties
calendar_v3.Schema$EventWorkingLocationProperties.customLocation [Fetch to Google fails]    ?: {
    label?: string;
} | null -> ?: {
    "label"?: string | null;
} | null
calendar_v3.Schema$EventWorkingLocationProperties.homeOffice    ?: any | null -> ?: unknown
calendar_v3.Schema$EventWorkingLocationProperties.officeLocation [Fetch to Google fails]    ?: {
    buildingId?: string;
    deskId?: string;
    floorId?: string;
    floorSectionId?: string;
    label?: string;
} | null -> ?: {
    "buildingId"?: string | null;
    "deskId"?: string | null;
    "floorId"?: string | null;
    "floorSectionId"?: string | null;
    "label"?: string | null;
} | null
calendar_v3.Schema$Events.items [Fetch to Google fails]    ?: Schema$Event[] -> ?: Schema$Event[]
calendar_v3.Params$Resource$Acl$Insert.requestBody [Fetch to Google fails]    ?: Schema$AclRule -> ?: Schema$AclRule
calendar_v3.Params$Resource$Acl$Patch.requestBody [Fetch to Google fails]    ?: Schema$AclRule -> ?: Schema$AclRule
calendar_v3.Params$Resource$Acl$Update.requestBody [Fetch to Google fails]    ?: Schema$AclRule -> ?: Schema$AclRule
calendar_v3.Params$Resource$Calendars$Insert.requestBody [Fetch to Google fails]    ?: Schema$Calendar -> ?: Schema$Calendar
calendar_v3.Params$Resource$Calendars$Patch.requestBody [Fetch to Google fails]    ?: Schema$Calendar -> ?: Schema$Calendar
calendar_v3.Params$Resource$Calendars$Update.requestBody [Fetch to Google fails]    ?: Schema$Calendar -> ?: Schema$Calendar
calendar_v3.Params$Resource$Events$Import.requestBody [Fetch to Google fails]    ?: Schema$Event -> ?: Schema$Event
calendar_v3.Params$Resource$Events$Insert.requestBody [Fetch to Google fails]    ?: Schema$Event -> ?: Schema$Event
calendar_v3.Params$Resource$Events$Patch.requestBody [Fetch to Google fails]    ?: Schema$Event -> ?: Schema$Event
calendar_v3.Params$Resource$Events$Update.requestBody [Fetch to Google fails]    ?: Schema$Event -> ?: Schema$Event
chat_v1.Params$Resource$Spaces$Streammessages$Appendstreammessagecontent    absent -> present
chat_v1.Params$Resource$Spaces$Streammessages$Commit    absent -> present
chat_v1.Params$Resource$Spaces$Streammessages$Create    absent -> present
chat_v1.Params$Resource$Spaces$Streammessages$Delete    absent -> present
chat_v1.Params$Resource$Spaces$Streammessages$Patch    absent -> present
chat_v1.Params$Resource$Spaces$Threads$Get    absent -> present
chat_v1.Params$Resource$Spaces$Threads$List    absent -> present
chat_v1.Params$Resource$Spaces$Threads$Patch    absent -> present
chat_v1.Resource$Spaces$Streammessages    absent -> present
chat_v1.Resource$Spaces$Threads    absent -> present
chat_v1.Schema$AppendStreamMessageContentRequest    absent -> present
chat_v1.Schema$Avatar    absent -> present
chat_v1.Schema$CancelStream    absent -> present
chat_v1.Schema$CommitStreamMessageRequest    absent -> present
chat_v1.Schema$CommitStreamMessageResponse    absent -> present
chat_v1.Schema$GoogleChatV1Icon    absent -> present
chat_v1.Schema$ListThreadsResponse    absent -> present
chat_v1.Schema$Step    absent -> present
chat_v1.Schema$Steps    absent -> present
chat_v1.Schema$StreamContentChunk    absent -> present
chat_v1.Schema$StreamMessage    absent -> present
chat_v1.Schema$SystemCommandMetadata    absent -> present
chat_v1.Schema$ThreadMetadata    absent -> present
chat_v1.Schema$AppendStreamMessageContentRequest.chunkToken    absent -> ?: string | null
chat_v1.Schema$AppendStreamMessageContentRequest.progressText    absent -> ?: string | null
chat_v1.Schema$AppendStreamMessageContentRequest.streamContentChunks    absent -> ?: Schema$StreamContentChunk[]
chat_v1.Schema$Avatar.emoji    absent -> ?: Schema$Emoji
chat_v1.Schema$CancelStream.streamMessage    absent -> ?: string | null
chat_v1.Schema$CommitStreamMessageRequest.chunkToken    absent -> ?: string | null
chat_v1.Schema$CommitStreamMessageRequest.streamContentChunks    absent -> ?: Schema$StreamContentChunk[]
chat_v1.Schema$CommitStreamMessageResponse.message    absent -> ?: Schema$Message
chat_v1.Schema$DeprecatedEvent.systemCommandMetadata    absent -> ?: Schema$SystemCommandMetadata
chat_v1.Schema$Elements.steps    absent -> ?: Schema$Steps
chat_v1.Schema$GoogleChatV1Icon.altText    absent -> ?: string | null
chat_v1.Schema$GoogleChatV1Icon.materialIcon    absent -> ?: Schema$GoogleAppsCardV1MaterialIcon
chat_v1.Schema$ListThreadsResponse.nextPageToken    absent -> ?: string | null
chat_v1.Schema$ListThreadsResponse.threads    absent -> ?: Schema$Thread[]
chat_v1.Schema$Space.sessionEnableTime    absent -> ?: string | null
chat_v1.Schema$Space.sessionState    absent -> ?: string | null
chat_v1.Schema$SpaceDetails.avatar    absent -> ?: Schema$Avatar
chat_v1.Schema$Status.details    ?: Array<{
    [key: string]: any;
}> | null -> ?: {
    [key: string]: unknown;
}[] | null
chat_v1.Schema$Step.description    absent -> ?: string | null
chat_v1.Schema$Step.title    absent -> ?: string | null
chat_v1.Schema$Steps.steps    absent -> ?: Schema$Step[]
chat_v1.Schema$StreamContentChunk.accessoryWidget    absent -> ?: Schema$AccessoryWidget
chat_v1.Schema$StreamContentChunk.card    absent -> ?: Schema$CardWithId
chat_v1.Schema$StreamContentChunk.citation    absent -> ?: Schema$Citation
chat_v1.Schema$StreamContentChunk.citedSource    absent -> ?: Schema$CitedSource
chat_v1.Schema$StreamContentChunk.step    absent -> ?: Schema$Step
chat_v1.Schema$StreamContentChunk.text    absent -> ?: string | null
chat_v1.Schema$StreamMessage.markupSyntax    absent -> ?: string | null
chat_v1.Schema$StreamMessage.name    absent -> ?: string | null
chat_v1.Schema$StreamMessage.nextChunkToken    absent -> ?: string | null
chat_v1.Schema$StreamMessage.progressText    absent -> ?: string | null
chat_v1.Schema$StreamMessage.referencedMessage    absent -> ?: string | null
chat_v1.Schema$StreamMessage.streamContentChunks    absent -> ?: Schema$StreamContentChunk[]
chat_v1.Schema$SystemCommandMetadata.cancelStream    absent -> ?: Schema$CancelStream
chat_v1.Schema$Thread.threadMetadata    absent -> ?: Schema$ThreadMetadata
chat_v1.Schema$ThreadMetadata.icon    absent -> ?: Schema$GoogleChatV1Icon
chat_v1.Schema$ThreadMetadata.title    absent -> ?: string | null
chat_v1.Params$Resource$Media$Upload.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
chat_v1.Params$Resource$Spaces$Streammessages$Appendstreammessagecontent.name    absent -> ?: string
chat_v1.Params$Resource$Spaces$Streammessages$Appendstreammessagecontent.requestBody    absent -> ?: Schema$AppendStreamMessageContentRequest
chat_v1.Params$Resource$Spaces$Streammessages$Commit.name    absent -> ?: string
chat_v1.Params$Resource$Spaces$Streammessages$Commit.requestBody    absent -> ?: Schema$CommitStreamMessageRequest
chat_v1.Params$Resource$Spaces$Streammessages$Create.parent    absent -> ?: string
chat_v1.Params$Resource$Spaces$Streammessages$Create.requestBody    absent -> ?: Schema$StreamMessage
chat_v1.Params$Resource$Spaces$Streammessages$Delete.name    absent -> ?: string
chat_v1.Params$Resource$Spaces$Streammessages$Patch.name    absent -> ?: string
chat_v1.Params$Resource$Spaces$Streammessages$Patch.requestBody    absent -> ?: Schema$StreamMessage
chat_v1.Params$Resource$Spaces$Streammessages$Patch.updateMask    absent -> ?: string
chat_v1.Params$Resource$Spaces$Threads$Get.name    absent -> ?: string
chat_v1.Params$Resource$Spaces$Threads$List.pageSize    absent -> ?: number
chat_v1.Params$Resource$Spaces$Threads$List.pageToken    absent -> ?: string
chat_v1.Params$Resource$Spaces$Threads$List.parent    absent -> ?: string
chat_v1.Params$Resource$Spaces$Threads$Patch.name    absent -> ?: string
chat_v1.Params$Resource$Spaces$Threads$Patch.requestBody    absent -> ?: Schema$Thread
chat_v1.Params$Resource$Spaces$Threads$Patch.updateMask    absent -> ?: string
drive_v3.Schema$About.driveThemes [Fetch to Google fails]    ?: Array<{
    backgroundImageLink?: string;
    colorRgb?: string;
    id?: string;
}> | null -> ?: {
    "backgroundImageLink"?: string | null;
    "colorRgb"?: string | null;
    "id"?: string | null;
}[] | null
drive_v3.Schema$About.storageQuota [Fetch to Google fails]    ?: {
    limit?: string;
    usage?: string;
    usageInDrive?: string;
    usageInDriveTrash?: string;
} | null -> ?: {
    "limit"?: string | null;
    "usage"?: string | null;
    "usageInDrive"?: string | null;
    "usageInDriveTrash"?: string | null;
} | null
drive_v3.Schema$About.teamDriveThemes [Fetch to Google fails]    ?: Array<{
    backgroundImageLink?: string;
    colorRgb?: string;
    id?: string;
}> | null -> ?: {
    "backgroundImageLink"?: string | null;
    "colorRgb"?: string | null;
    "id"?: string | null;
}[] | null
drive_v3.Schema$Change.drive [Fetch to Google fails]    ?: Schema$Drive -> ?: Schema$Drive
drive_v3.Schema$Change.file [Fetch to Google fails]    ?: Schema$File -> ?: Schema$File
drive_v3.Schema$Change.teamDrive [Fetch to Google fails]    ?: Schema$TeamDrive -> ?: Schema$TeamDrive
drive_v3.Schema$ChangeList.changes [Fetch to Google fails]    ?: Schema$Change[] -> ?: Schema$Change[]
drive_v3.Schema$Comment.quotedFileContent [Fetch to Google fails]    ?: {
    mimeType?: string;
    value?: string;
} | null -> ?: {
    "mimeType"?: string | null;
    "value"?: string | null;
} | null
drive_v3.Schema$CommentList.comments [Fetch to Google fails]    ?: Schema$Comment[] -> ?: Schema$Comment[]
drive_v3.Schema$Drive.backgroundImageFile [Fetch to Google fails]    ?: {
    id?: string;
    width?: number;
    xCoordinate?: number;
    yCoordinate?: number;
} | null -> ?: {
    "id"?: string | null;
    "width"?: number | null;
    "xCoordinate"?: number | null;
    "yCoordinate"?: number | null;
} | null
drive_v3.Schema$Drive.capabilities [Fetch to Google fails]    ?: {
    canAddChildren?: boolean;
    canChangeCopyRequiresWriterPermissionRestriction?: boolean;
    canChangeDomainUsersOnlyRestriction?: boolean;
    canChangeDownloadRestriction?: boolean;
    canChangeDriveBackground?: boolean;
    canChangeDriveMembersOnlyRestriction?: boolean;
    canChangeSharingFoldersRequiresOrganizerPermissionRestriction?: boolean;
    canComment?: boolean;
    canCopy?: boolean;
    canDeleteChildren?: boolean;
    canDeleteDrive?: boolean;
    canDownload?: boolean;
    canEdit?: boolean;
    canListChildren?: boolean;
    canManageMembers?: boolean;
    canReadRevisions?: boolean;
    canRename?: boolean;
    canRenameDrive?: boolean;
    canResetDriveRestrictions?: boolean;
    canShare?: boolean;
    canTrashChildren?: boolean;
} | null -> ?: {
    "canAddChildren"?: boolean | null;
    "canChangeCopyRequiresWriterPermissionRestriction"?: boolean | null;
    "canChangeDomainUsersOnlyRestriction"?: boolean | null;
    "canChangeDownloadRestriction"?: boolean | null;
    "canChangeDriveBackground"?: boolean | null;
    "canChangeDriveMembersOnlyRestriction"?: boolean | null;
    "canChangeSharingFoldersRequiresOrganizerPermissionRestriction"?: boolean | null;
    "canComment"?: boolean | null;
    "canCopy"?: boolean | null;
    "canDeleteChildren"?: boolean | null;
    "canDeleteDrive"?: boolean | null;
    "canDownload"?: boolean | null;
    "canEdit"?: boolean | null;
    "canListChildren"?: boolean | null;
    "canManageMembers"?: boolean | null;
    "canReadRevisions"?: boolean | null;
    "canRename"?: boolean | null;
    "canRenameDrive"?: boolean | null;
    "canResetDriveRestrictions"?: boolean | null;
    "canShare"?: boolean | null;
    "canTrashChildren"?: boolean | null;
} | null
drive_v3.Schema$Drive.restrictions [Fetch to Google fails]    ?: {
    adminManagedRestrictions?: boolean;
    copyRequiresWriterPermission?: boolean;
    domainUsersOnly?: boolean;
    downloadRestriction?: Schema$DownloadRestriction;
    driveMembersOnly?: boolean;
    sharingFoldersRequiresOrganizerPermission?: boolean;
} | null -> ?: {
    "adminManagedRestrictions"?: boolean | null;
    "copyRequiresWriterPermission"?: boolean | null;
    "domainUsersOnly"?: boolean | null;
    "downloadRestriction"?: Schema$DownloadRestriction;
    "driveMembersOnly"?: boolean | null;
    "sharingFoldersRequiresOrganizerPermission"?: boolean | null;
} | null
drive_v3.Schema$DriveList.drives [Fetch to Google fails]    ?: Schema$Drive[] -> ?: Schema$Drive[]
drive_v3.Schema$File.capabilities [Fetch to Google fails]    ?: {
    canAcceptOwnership?: boolean;
    canAccessViaGenAi?: boolean;
    canAddChildren?: boolean;
    canAddFolderFromAnotherDrive?: boolean;
    canAddMyDriveParent?: boolean;
    canChangeCopyRequiresWriterPermission?: boolean;
    canChangeItemDownloadRestriction?: boolean;
    canChangeSecurityUpdateEnabled?: boolean;
    canChangeViewersCanCopyContent?: boolean;
    canComment?: boolean;
    canCopy?: boolean;
    canDelete?: boolean;
    canDeleteChildren?: boolean;
    canDisableInheritedPermissions?: boolean;
    canDownload?: boolean;
    canEdit?: boolean;
    canEnableInheritedPermissions?: boolean;
    canListChildren?: boolean;
    canModifyContent?: boolean;
    canModifyContentRestriction?: boolean;
    canModifyEditorContentRestriction?: boolean;
    canModifyLabels?: boolean;
    canModifyOwnerContentRestriction?: boolean;
    canMoveChildrenOutOfDrive?: boolean;
    canMoveChildrenOutOfTeamDrive?: boolean;
    canMoveChildrenWithinDrive?: boolean;
    canMoveChildrenWithinTeamDrive?: boolean;
    canMoveItemIntoTeamDrive?: boolean;
    canMoveItemOutOfDrive?: boolean;
    canMoveItemOutOfTeamDrive?: boolean;
    canMoveItemWithinDrive?: boolean;
    canMoveItemWithinTeamDrive?: boolean;
    canMoveTeamDriveItem?: boolean;
    canReadDrive?: boolean;
    canReadLabels?: boolean;
    canReadRevisions?: boolean;
    canReadTeamDrive?: boolean;
    canRemoveChildren?: boolean;
    canRemoveContentRestriction?: boolean;
    canRemoveMyDriveParent?: boolean;
    canRename?: boolean;
    canShare?: boolean;
    canStartApproval?: boolean;
    canTrash?: boolean;
    canTrashChildren?: boolean;
    canUntrash?: boolean;
} | null -> ?: {
    "canAcceptOwnership"?: boolean | null;
    "canAccessViaGenAi"?: boolean | null;
    "canAddChildren"?: boolean | null;
    "canAddFolderFromAnotherDrive"?: boolean | null;
    "canAddMyDriveParent"?: boolean | null;
    "canChangeCopyRequiresWriterPermission"?: boolean | null;
    "canChangeItemDownloadRestriction"?: boolean | null;
    "canChangeSecurityUpdateEnabled"?: boolean | null;
    "canChangeViewersCanCopyContent"?: boolean | null;
    "canComment"?: boolean | null;
    "canCopy"?: boolean | null;
    "canDelete"?: boolean | null;
    "canDeleteChildren"?: boolean | null;
    "canDisableInheritedPermissions"?: boolean | null;
    "canDownload"?: boolean | null;
    "canEdit"?: boolean | null;
    "canEnableInheritedPermissions"?: boolean | null;
    "canListChildren"?: boolean | null;
    "canModifyContent"?: boolean | null;
    "canModifyContentRestriction"?: boolean | null;
    "canModifyEditorContentRestriction"?: boolean | null;
    "canModifyLabels"?: boolean | null;
    "canModifyOwnerContentRestriction"?: boolean | null;
    "canMoveChildrenOutOfDrive"?: boolean | null;
    "canMoveChildrenOutOfTeamDrive"?: boolean | null;
    "canMoveChildrenWithinDrive"?: boolean | null;
    "canMoveChildrenWithinTeamDrive"?: boolean | null;
    "canMoveItemIntoTeamDrive"?: boolean | null;
    "canMoveItemOutOfDrive"?: boolean | null;
    "canMoveItemOutOfTeamDrive"?: boolean | null;
    "canMoveItemWithinDrive"?: boolean | null;
    "canMoveItemWithinTeamDrive"?: boolean | null;
    "canMoveTeamDriveItem"?: boolean | null;
    "canReadDrive"?: boolean | null;
    "canReadLabels"?: boolean | null;
    "canReadRevisions"?: boolean | null;
    "canReadTeamDrive"?: boolean | null;
    "canRemoveChildren"?: boolean | null;
    "canRemoveContentRestriction"?: boolean | null;
    "canRemoveMyDriveParent"?: boolean | null;
    "canRename"?: boolean | null;
    "canShare"?: boolean | null;
    "canStartApproval"?: boolean | null;
    "canTrash"?: boolean | null;
    "canTrashChildren"?: boolean | null;
    "canUntrash"?: boolean | null;
} | null
drive_v3.Schema$File.contentHints [Fetch to Google fails]    ?: {
    indexableText?: string;
    thumbnail?: {
        image?: string;
        mimeType?: string;
    };
} | null -> ?: {
    "indexableText"?: string | null;
    "thumbnail"?: {
        "image"?: string | null;
        "mimeType"?: string | null;
    } | null;
} | null
drive_v3.Schema$File.imageMediaMetadata [Fetch to Google fails]    ?: {
    aperture?: number;
    cameraMake?: string;
    cameraModel?: string;
    colorSpace?: string;
    exposureBias?: number;
    exposureMode?: string;
    exposureTime?: number;
    flashUsed?: boolean;
    focalLength?: number;
    height?: number;
    isoSpeed?: number;
    lens?: string;
    location?: {
        altitude?: number;
        latitude?: number;
        longitude?: number;
    };
    maxApertureValue?: number;
    meteringMode?: string;
    rotation?: number;
    sensor?: string;
    subjectDistance?: number;
    time?: string;
    whiteBalance?: string;
    width?: number;
} | null -> ?: {
    "aperture"?: number | null;
    "cameraMake"?: string | null;
    "cameraModel"?: string | null;
    "colorSpace"?: string | null;
    "exposureBias"?: number | null;
    "exposureMode"?: string | null;
    "exposureTime"?: number | null;
    "flashUsed"?: boolean | null;
    "focalLength"?: number | null;
    "height"?: number | null;
    "isoSpeed"?: number | null;
    "lens"?: string | null;
    "location"?: {
        "altitude"?: number | null;
        "latitude"?: number | null;
        "longitude"?: number | null;
    } | null;
    "maxApertureValue"?: number | null;
    "meteringMode"?: string | null;
    "rotation"?: number | null;
    "sensor"?: string | null;
    "subjectDistance"?: number | null;
    "time"?: string | null;
    "whiteBalance"?: string | null;
    "width"?: number | null;
} | null
drive_v3.Schema$File.labelInfo    ?: {
    labels?: Schema$Label[];
} | null -> ?: {
    "labels"?: Schema$Label[];
} | null
drive_v3.Schema$File.linkShareMetadata [Fetch to Google fails]    ?: {
    securityUpdateEligible?: boolean;
    securityUpdateEnabled?: boolean;
} | null -> ?: {
    "securityUpdateEligible"?: boolean | null;
    "securityUpdateEnabled"?: boolean | null;
} | null
drive_v3.Schema$File.permissions [Fetch to Google fails]    ?: Schema$Permission[] -> ?: Schema$Permission[]
drive_v3.Schema$File.shortcutDetails [Fetch to Google fails]    ?: {
    targetId?: string;
    targetMimeType?: string;
    targetResourceKey?: string;
} | null -> ?: {
    "targetId"?: string | null;
    "targetMimeType"?: string | null;
    "targetResourceKey"?: string | null;
    "targetUrl"?: string | null;
} | null
drive_v3.Schema$File.videoMediaMetadata [Fetch to Google fails]    ?: {
    durationMillis?: string;
    height?: number;
    width?: number;
} | null -> ?: {
    "durationMillis"?: string | null;
    "height"?: number | null;
    "width"?: number | null;
} | null
drive_v3.Schema$FileList.files [Fetch to Google fails]    ?: Schema$File[] -> ?: Schema$File[]
drive_v3.Schema$Operation.metadata    ?: {
    [key: string]: any;
} | null -> ?: {
    [key: string]: unknown;
} | null
drive_v3.Schema$Operation.response    ?: {
    [key: string]: any;
} | null -> ?: {
    [key: string]: unknown;
} | null
drive_v3.Schema$Permission.permissionDetails [Fetch to Google fails]    ?: Array<{
    inherited?: boolean;
    inheritedFrom?: string;
    permissionType?: string;
    role?: string;
}> | null -> ?: {
    "inherited"?: boolean | null;
    "inheritedFrom"?: string | null;
    "permissionType"?: string | null;
    "role"?: string | null;
}[] | null
drive_v3.Schema$Permission.teamDrivePermissionDetails [Fetch to Google fails]    ?: Array<{
    inherited?: boolean;
    inheritedFrom?: string;
    role?: string;
    teamDrivePermissionType?: string;
}> | null -> ?: {
    "inherited"?: boolean | null;
    "inheritedFrom"?: string | null;
    "role"?: string | null;
    "teamDrivePermissionType"?: string | null;
}[] | null
drive_v3.Schema$PermissionList.permissions [Fetch to Google fails]    ?: Schema$Permission[] -> ?: Schema$Permission[]
drive_v3.Schema$Status.details    ?: Array<{
    [key: string]: any;
}> | null -> ?: {
    [key: string]: unknown;
}[] | null
drive_v3.Schema$TeamDrive.backgroundImageFile [Fetch to Google fails]    ?: {
    id?: string;
    width?: number;
    xCoordinate?: number;
    yCoordinate?: number;
} | null -> ?: {
    "id"?: string | null;
    "width"?: number | null;
    "xCoordinate"?: number | null;
    "yCoordinate"?: number | null;
} | null
drive_v3.Schema$TeamDrive.capabilities [Fetch to Google fails]    ?: {
    canAddChildren?: boolean;
    canChangeCopyRequiresWriterPermissionRestriction?: boolean;
    canChangeDomainUsersOnlyRestriction?: boolean;
    canChangeDownloadRestriction?: boolean;
    canChangeSharingFoldersRequiresOrganizerPermissionRestriction?: boolean;
    canChangeTeamDriveBackground?: boolean;
    canChangeTeamMembersOnlyRestriction?: boolean;
    canComment?: boolean;
    canCopy?: boolean;
    canDeleteChildren?: boolean;
    canDeleteTeamDrive?: boolean;
    canDownload?: boolean;
    canEdit?: boolean;
    canListChildren?: boolean;
    canManageMembers?: boolean;
    canReadRevisions?: boolean;
    canRemoveChildren?: boolean;
    canRename?: boolean;
    canRenameTeamDrive?: boolean;
    canResetTeamDriveRestrictions?: boolean;
    canShare?: boolean;
    canTrashChildren?: boolean;
} | null -> ?: {
    "canAddChildren"?: boolean | null;
    "canChangeCopyRequiresWriterPermissionRestriction"?: boolean | null;
    "canChangeDomainUsersOnlyRestriction"?: boolean | null;
    "canChangeDownloadRestriction"?: boolean | null;
    "canChangeSharingFoldersRequiresOrganizerPermissionRestriction"?: boolean | null;
    "canChangeTeamDriveBackground"?: boolean | null;
    "canChangeTeamMembersOnlyRestriction"?: boolean | null;
    "canComment"?: boolean | null;
    "canCopy"?: boolean | null;
    "canDeleteChildren"?: boolean | null;
    "canDeleteTeamDrive"?: boolean | null;
    "canDownload"?: boolean | null;
    "canEdit"?: boolean | null;
    "canListChildren"?: boolean | null;
    "canManageMembers"?: boolean | null;
    "canReadRevisions"?: boolean | null;
    "canRemoveChildren"?: boolean | null;
    "canRename"?: boolean | null;
    "canRenameTeamDrive"?: boolean | null;
    "canResetTeamDriveRestrictions"?: boolean | null;
    "canShare"?: boolean | null;
    "canTrashChildren"?: boolean | null;
} | null
drive_v3.Schema$TeamDrive.restrictions [Fetch to Google fails]    ?: {
    adminManagedRestrictions?: boolean;
    copyRequiresWriterPermission?: boolean;
    domainUsersOnly?: boolean;
    downloadRestriction?: Schema$DownloadRestriction;
    sharingFoldersRequiresOrganizerPermission?: boolean;
    teamMembersOnly?: boolean;
} | null -> ?: {
    "adminManagedRestrictions"?: boolean | null;
    "copyRequiresWriterPermission"?: boolean | null;
    "domainUsersOnly"?: boolean | null;
    "downloadRestriction"?: Schema$DownloadRestriction;
    "sharingFoldersRequiresOrganizerPermission"?: boolean | null;
    "teamMembersOnly"?: boolean | null;
} | null
drive_v3.Schema$TeamDriveList.teamDrives [Fetch to Google fails]    ?: Schema$TeamDrive[] -> ?: Schema$TeamDrive[]
drive_v3.Params$Resource$Comments$Create.requestBody [Fetch to Google fails]    ?: Schema$Comment -> ?: Schema$Comment
drive_v3.Params$Resource$Comments$Update.requestBody [Fetch to Google fails]    ?: Schema$Comment -> ?: Schema$Comment
drive_v3.Params$Resource$Drives$Create.requestBody [Fetch to Google fails]    ?: Schema$Drive -> ?: Schema$Drive
drive_v3.Params$Resource$Drives$Update.requestBody [Fetch to Google fails]    ?: Schema$Drive -> ?: Schema$Drive
drive_v3.Params$Resource$Files$Copy.requestBody [Fetch to Google fails]    ?: Schema$File -> ?: Schema$File
drive_v3.Params$Resource$Files$Create.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
drive_v3.Params$Resource$Files$Create.requestBody [Fetch to Google fails]    ?: Schema$File -> ?: Schema$File
drive_v3.Params$Resource$Files$Update.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
drive_v3.Params$Resource$Files$Update.requestBody [Fetch to Google fails]    ?: Schema$File -> ?: Schema$File
drive_v3.Params$Resource$Permissions$Create.requestBody [Fetch to Google fails]    ?: Schema$Permission -> ?: Schema$Permission
drive_v3.Params$Resource$Permissions$Update.requestBody [Fetch to Google fails]    ?: Schema$Permission -> ?: Schema$Permission
drive_v3.Params$Resource$Teamdrives$Create.requestBody [Fetch to Google fails]    ?: Schema$TeamDrive -> ?: Schema$TeamDrive
drive_v3.Params$Resource$Teamdrives$Update.requestBody [Fetch to Google fails]    ?: Schema$TeamDrive -> ?: Schema$TeamDrive
gmail_v1.Params$Resource$Users$Drafts$Create.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
gmail_v1.Params$Resource$Users$Drafts$Send.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
gmail_v1.Params$Resource$Users$Drafts$Update.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
gmail_v1.Params$Resource$Users$Messages$Import.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
gmail_v1.Params$Resource$Users$Messages$Insert.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
gmail_v1.Params$Resource$Users$Messages$Send.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
people_v1.Schema$Status.details    ?: Array<{
    [key: string]: any;
}> | null -> ?: {
    [key: string]: unknown;
}[] | null
sheets_v4.Schema$Drawing    absent -> present
sheets_v4.Schema$DropdownStyle    absent -> present
sheets_v4.Schema$EmbeddedImage    absent -> present
sheets_v4.Schema$BooleanCondition.allowMultipleSelections    absent -> ?: boolean | null
sheets_v4.Schema$ConditionValue.dropdownStyle    absent -> ?: Schema$DropdownStyle
sheets_v4.Schema$DataFilterValueRange.values    ?: any[][] | null -> ?: unknown[][] | null
sheets_v4.Schema$DataValidationRule.customUiMode    absent -> ?: string | null
sheets_v4.Schema$Drawing.drawingId    absent -> ?: number | null
sheets_v4.Schema$Drawing.position    absent -> ?: Schema$EmbeddedObjectPosition
sheets_v4.Schema$DropdownStyle.backgroundColorStyle    absent -> ?: Schema$ColorStyle
sheets_v4.Schema$DropdownStyle.foregroundColorStyle    absent -> ?: Schema$ColorStyle
sheets_v4.Schema$EmbeddedImage.embeddedImageId    absent -> ?: number | null
sheets_v4.Schema$EmbeddedImage.position    absent -> ?: Schema$EmbeddedObjectPosition
sheets_v4.Schema$Sheet.drawings    absent -> ?: Schema$Drawing[]
sheets_v4.Schema$Sheet.embeddedImages    absent -> ?: Schema$EmbeddedImage[]
sheets_v4.Schema$ValueRange.values    ?: any[][] | null -> ?: unknown[][] | null
tasks_v1.Schema$Date    absent -> present
tasks_v1.Schema$Deadline    absent -> present
tasks_v1.Schema$Date.day    absent -> ?: number | null
tasks_v1.Schema$Date.month    absent -> ?: number | null
tasks_v1.Schema$Date.year    absent -> ?: number | null
tasks_v1.Schema$Deadline.date    absent -> ?: Schema$Date
tasks_v1.Schema$Task.deadline    absent -> ?: Schema$Deadline
tasks_v1.Schema$Task.links [Fetch to Google fails]    ?: Array<{
    description?: string;
    link?: string;
    type?: string;
}> | null -> ?: {
    "description"?: string | null;
    "link"?: string | null;
    "type"?: string | null;
}[] | null
tasks_v1.Schema$Tasks.items [Fetch to Google fails]    ?: Schema$Task[] -> ?: Schema$Task[]
tasks_v1.Params$Resource$Tasks$Insert.requestBody [Fetch to Google fails]    ?: Schema$Task -> ?: Schema$Task
tasks_v1.Params$Resource$Tasks$Patch.requestBody [Fetch to Google fails]    ?: Schema$Task -> ?: Schema$Task
tasks_v1.Params$Resource$Tasks$Update.requestBody [Fetch to Google fails]    ?: Schema$Task -> ?: Schema$Task
youtube_v3.Schema$Channel.contentDetails [Fetch to Google fails]    ?: Schema$ChannelContentDetails -> ?: Schema$ChannelContentDetails
youtube_v3.Schema$ChannelContentDetails.relatedPlaylists [Fetch to Google fails]    ?: {
    favorites?: string;
    likes?: string;
    uploads?: string;
    watchHistory?: string;
    watchLater?: string;
} | null -> ?: {
    "favorites"?: string | null;
    "likes"?: string | null;
    "uploads"?: string | null;
    "watchHistory"?: string | null;
    "watchLater"?: string | null;
} | null
youtube_v3.Schema$ChannelListResponse.items [Fetch to Google fails]    ?: Schema$Channel[] -> ?: Schema$Channel[]
youtube_v3.Params$Resource$Captions$Insert.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
youtube_v3.Params$Resource$Captions$Update.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
youtube_v3.Params$Resource$Channelbanners$Insert.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
youtube_v3.Params$Resource$Channels$Update.requestBody [Fetch to Google fails]    ?: Schema$Channel -> ?: Schema$Channel
youtube_v3.Params$Resource$Playlistimages$Insert.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
youtube_v3.Params$Resource$Playlistimages$Update.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
youtube_v3.Params$Resource$Thumbnails$Set.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
youtube_v3.Params$Resource$Thumbnails$Set.requestBody    ?: {} -> absent
youtube_v3.Params$Resource$Videos$Insert.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
youtube_v3.Params$Resource$Watermarks$Set.media [Google to Fetch fails]    ?: {
    mimeType?: string;
    body?: any;
} -> ?: MediaUpload
```
