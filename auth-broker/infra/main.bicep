targetScope = 'subscription'

@minLength(1)
@maxLength(64)
@description('Name of the environment. Also names the resource group (rg-<name>) and seeds a short unique hash for every resource.')
param environmentName string

@minLength(1)
@description('Primary location for all resources and the Flex Consumption function app.')
@allowed([
  'australiaeast'
  'brazilsouth'
  'canadacentral'
  'centralindia'
  'centralus'
  'eastasia'
  'eastus'
  'eastus2'
  'francecentral'
  'germanywestcentral'
  'japaneast'
  'koreacentral'
  'northcentralus'
  'northeurope'
  'southcentralus'
  'southeastasia'
  'swedencentral'
  'uksouth'
  'westeurope'
  'westus'
  'westus2'
  'westus3'
])
@metadata({
  azd: {
    type: 'location'
  }
})
param location string

@description('Client ID of the GitHub App that Wrapped signs in with. Public value, not a secret.')
param githubClientId string

@description('Use a Key Vault reference and attach the broker to its VNet. Otherwise preserve the existing Function App secret setting.')
param useKeyVaultSecret bool = false

@description('Comma-separated browser origins allowed to call the broker, e.g. https://jamesmontemagno.github.io,http://localhost:5173')
param allowedOrigins string

@description('Comma-separated redirect URIs the broker accepts. Each must also be a callback URL on the GitHub App.')
param allowedRedirectUris string

@description('Allow the snapshot API to read, publish and delete public shares. Does not affect activity counters.')
@allowed(['true', 'false'])
param publicShareLinksEnabled string = 'false'

param resourceGroupName string = ''

@description('Principal that may write the GitHub client secret into Key Vault (defaults to whoever deploys).')
param principalId string = deployer().objectId

@description('Put Azure Front Door Standard (edge cache + per-IP rate limits) in front of the broker and only accept traffic from it.')
param enableFrontDoor bool = true

@description('Upper bound on Flex Consumption instances. Above ~250 at 2 GB (1 core each), request a regional core quota increase first.')
param maximumInstanceCount int = 500

@description('Warm HTTP instances kept running so sign-in never waits on a cold start.')
param alwaysReadyHttpInstances int = 1

@description('Address range for the private network. Override if it overlaps a connected network.')
param virtualNetworkAddressPrefix string = '10.20.0.0/16'

@description('Address range for the Flex Consumption integration subnet.')
param functionIntegrationSubnetAddressPrefix string = '10.20.0.0/26'

@description('Address range for the Key Vault private endpoint subnet.')
param keyVaultPrivateEndpointSubnetAddressPrefix string = '10.20.1.0/27'

@description('Daily Log Analytics ingestion cap in GB, so a traffic spike cannot run up an unbounded telemetry bill. -1 = no cap.')
param logAnalyticsDailyQuotaGb int = 5

@description('Email for alerts and budget notifications (ALERT_EMAIL). Empty skips alerting.')
param alertEmail string = ''

@description('Monthly resource group budget (MONTHLY_BUDGET); 0 skips the budget.')
param monthlyBudget int = 0

@description('Budget period start, yyyy-MM-01 (BUDGET_START_DATE). Set once and leave it.')
param budgetStartDate string = ''

var abbrs = loadJsonContent('./abbreviations.json')
var resourceToken = toLower(uniqueString(subscription().id, environmentName, location))
var tags = { 'azd-env-name': environmentName }
var functionAppName = '${abbrs.webSitesFunctions}${resourceToken}'
var deploymentStorageContainerName = 'app-package-${take(functionAppName, 32)}-${take(toLower(uniqueString(functionAppName, resourceToken)), 7)}'
var secretName = 'github-client-secret'

resource rg 'Microsoft.Resources/resourceGroups@2021-04-01' = {
  name: !empty(resourceGroupName) ? resourceGroupName : '${abbrs.resourcesResourceGroups}${environmentName}'
  location: location
  tags: tags
}

module apiUserAssignedIdentity 'br/public:avm/res/managed-identity/user-assigned-identity:0.4.1' = {
  name: 'apiUserAssignedIdentity'
  scope: rg
  params: {
    location: location
    tags: tags
    name: '${abbrs.managedIdentityUserAssignedIdentities}${resourceToken}'
  }
}

module appServicePlan 'br/public:avm/res/web/serverfarm:0.1.1' = {
  name: 'appserviceplan'
  scope: rg
  params: {
    name: '${abbrs.webServerFarms}${resourceToken}'
    sku: {
      name: 'FC1'
      tier: 'FlexConsumption'
    }
    reserved: true
    location: location
    tags: tags
  }
}

module storage 'br/public:avm/res/storage/storage-account:0.8.3' = {
  name: 'storage'
  scope: rg
  params: {
    name: '${abbrs.storageStorageAccounts}${resourceToken}'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    dnsEndpointType: 'Standard'
    publicNetworkAccess: 'Enabled'
    networkAcls: {
      defaultAction: 'Allow'
      bypass: 'AzureServices'
    }
    blobServices: {
      containers: [{ name: deploymentStorageContainerName }]
    }
    minimumTlsVersion: 'TLS1_2'
    location: location
    tags: tags
  }
}

module vault 'app/keyvault.bicep' = {
  name: 'keyvault'
  scope: rg
  params: {
    name: '${abbrs.keyVaultVaults}${resourceToken}'
    location: location
    tags: tags
    readerPrincipalId: apiUserAssignedIdentity.outputs.principalId
    writerPrincipalId: principalId
  }
}

module privateNetworking 'app/network.bicep' = {
  name: 'private-networking'
  scope: rg
  params: {
    name: '${abbrs.networkVirtualNetworks}${resourceToken}'
    privateEndpointName: '${abbrs.networkPrivateEndpoints}${resourceToken}'
    integrationSubnetName: '${abbrs.networkVirtualNetworksSubnets}integration'
    privateEndpointSubnetName: '${abbrs.networkVirtualNetworksSubnets}private-endpoints'
    location: location
    tags: tags
    virtualNetworkAddressPrefix: virtualNetworkAddressPrefix
    functionIntegrationSubnetAddressPrefix: functionIntegrationSubnetAddressPrefix
    keyVaultPrivateEndpointSubnetAddressPrefix: keyVaultPrivateEndpointSubnetAddressPrefix
    vaultResourceId: vault.outputs.resourceId
  }
}

module api './app/api.bicep' = {
  name: 'api'
  scope: rg
  params: {
    name: functionAppName
    location: location
    tags: tags
    applicationInsightsName: monitoring.outputs.name
    appServicePlanId: appServicePlan.outputs.resourceId
    runtimeName: 'node'
    runtimeVersion: '22'
    storageAccountName: storage.outputs.name
    deploymentStorageContainerName: deploymentStorageContainerName
    virtualNetworkSubnetId: useKeyVaultSecret ? privateNetworking.outputs.integrationSubnetId : null
    identityId: apiUserAssignedIdentity.outputs.resourceId
    identityClientId: apiUserAssignedIdentity.outputs.clientId
    allowedOrigins: map(split(allowedOrigins, ','), o => trim(o))
    maximumInstanceCount: maximumInstanceCount
    alwaysReadyHttpInstances: alwaysReadyHttpInstances
    frontDoorId: enableFrontDoor ? frontDoorProfile!.outputs.frontDoorId : ''
    appSettings: union({
      GITHUB_CLIENT_ID: githubClientId
      ALLOWED_ORIGINS: allowedOrigins
      ALLOWED_REDIRECT_URIS: allowedRedirectUris
      PUBLIC_SHARE_LINKS_ENABLED: publicShareLinksEnabled
    }, useKeyVaultSecret ? {
      GITHUB_CLIENT_SECRET: '@Microsoft.KeyVault(SecretUri=${vault.outputs.uri}secrets/${secretName})'
    } : {})
  }
}

module frontDoorProfile 'app/frontdoor-profile.bicep' = if (enableFrontDoor) {
  name: 'frontdoor-profile'
  scope: rg
  params: {
    name: '${abbrs.cdnProfiles}${resourceToken}'
    tags: tags
  }
}

module frontDoor 'app/frontdoor.bicep' = if (enableFrontDoor) {
  name: 'frontdoor'
  scope: rg
  params: {
    profileName: frontDoorProfile!.outputs.name
    endpointName: '${abbrs.cdnProfilesEndpoints}${resourceToken}'
    // WAF policy names must be alphanumeric.
    wafPolicyName: '${abbrs.networkFirewallPoliciesWebApplication}${resourceToken}'
    tags: tags
    originHostName: api.outputs.defaultHostname
  }
}

module rbac 'app/rbac.bicep' = {
  name: 'rbacAssignments'
  scope: rg
  params: {
    storageAccountName: storage.outputs.name
    appInsightsName: monitoring.outputs.name
    managedIdentityPrincipalId: apiUserAssignedIdentity.outputs.principalId
    enableBlob: true
    enableQueue: false
    enableTable: true
  }
}

module logAnalytics 'br/public:avm/res/operational-insights/workspace:0.11.1' = {
  name: '${uniqueString(deployment().name, location)}-loganalytics'
  scope: rg
  params: {
    name: '${abbrs.operationalInsightsWorkspaces}${resourceToken}'
    location: location
    tags: tags
    dataRetention: 30
    dailyQuotaGb: logAnalyticsDailyQuotaGb
  }
}

module monitoring 'br/public:avm/res/insights/component:0.6.0' = {
  name: '${uniqueString(deployment().name, location)}-appinsights'
  scope: rg
  params: {
    name: '${abbrs.insightsComponents}${resourceToken}'
    location: location
    tags: tags
    workspaceResourceId: logAnalytics.outputs.resourceId
    disableLocalAuth: true
  }
}

module alerts 'app/alerts.bicep' = if (!empty(alertEmail)) {
  name: 'alerts'
  scope: rg
  params: {
    name: resourceToken
    tags: tags
    alertEmail: alertEmail
    appInsightsName: monitoring.outputs.name
    frontDoorProfileName: enableFrontDoor ? frontDoorProfile!.outputs.name : ''
    monthlyBudget: monthlyBudget
    budgetStartDate: budgetStartDate
  }
}

output AZURE_LOCATION string = location
output AZURE_TENANT_ID string = tenant().tenantId
output AZURE_RESOURCE_GROUP string = rg.name
output AZURE_FUNCTION_NAME string = api.outputs.SERVICE_API_NAME
output AZURE_KEY_VAULT_NAME string = vault.outputs.name
output GITHUB_CLIENT_SECRET_NAME string = secretName
// With Front Door on, the function only answers Front Door, so the frontend (VITE_AUTH_BROKER_URL) must use this URL.
output AUTH_BROKER_URL string = enableFrontDoor ? 'https://${frontDoor!.outputs.hostName}' : 'https://${api.outputs.defaultHostname}'
