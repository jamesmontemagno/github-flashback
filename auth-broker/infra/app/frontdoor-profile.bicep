@description('Front Door profile name.')
param name string
param tags object = {}

// Created on its own so its frontDoorId can lock the function app down before the endpoint and routes exist.
resource profile 'Microsoft.Cdn/profiles@2024-02-01' = {
  name: name
  location: 'global'
  tags: tags
  sku: {
    name: 'Standard_AzureFrontDoor'
  }
}

output name string = profile.name
output frontDoorId string = profile.properties.frontDoorId
