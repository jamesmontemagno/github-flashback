@description('Prefix for alert and action group names.')
param name string
param tags object = {}
@description('Email address that receives every alert and budget notification.')
param alertEmail string
param appInsightsName string
@description('Front Door profile to watch; empty skips the edge alerts.')
param frontDoorProfileName string = ''
@description('Monthly resource group budget in the billing currency; 0 skips the budget.')
param monthlyBudget int = 0
@description('First day of the budget period (yyyy-MM-01). Keep it fixed: budgets reject start date changes.')
param budgetStartDate string = ''

resource appInsights 'Microsoft.Insights/components@2020-02-02' existing = {
  name: appInsightsName
}

resource frontDoor 'Microsoft.Cdn/profiles@2024-02-01' existing = if (!empty(frontDoorProfileName)) {
  name: frontDoorProfileName
}

resource actionGroup 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: 'ag-${name}'
  location: 'global'
  tags: tags
  properties: {
    groupShortName: 'wrapped'
    enabled: true
    emailReceivers: [
      {
        name: 'owner'
        emailAddress: alertEmail
        useCommonAlertSchema: true
      }
    ]
  }
}

var actions = [{ actionGroupId: actionGroup.id }]

resource failedRequests 'Microsoft.Insights/metricAlerts@2018-03-01' = {
  name: 'alert-${name}-failed-requests'
  location: 'global'
  tags: tags
  properties: {
    description: 'Auth broker answered more than 25 failed (5xx) requests in 5 minutes.'
    severity: 2
    enabled: true
    scopes: [appInsights.id]
    evaluationFrequency: 'PT1M'
    windowSize: 'PT5M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'FailedRequests'
          metricNamespace: 'microsoft.insights/components'
          metricName: 'requests/failed'
          operator: 'GreaterThan'
          threshold: 25
          timeAggregation: 'Count'
        }
      ]
    }
    actions: actions
  }
}

resource exceptions 'Microsoft.Insights/metricAlerts@2018-03-01' = {
  name: 'alert-${name}-exceptions'
  location: 'global'
  tags: tags
  properties: {
    description: 'Auth broker logged more than 25 exceptions in 5 minutes (storage or GitHub outages).'
    severity: 2
    enabled: true
    scopes: [appInsights.id]
    evaluationFrequency: 'PT1M'
    windowSize: 'PT5M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'Exceptions'
          metricNamespace: 'microsoft.insights/components'
          metricName: 'exceptions/count'
          operator: 'GreaterThan'
          threshold: 25
          timeAggregation: 'Count'
        }
      ]
    }
    actions: actions
  }
}

resource edge5xx 'Microsoft.Insights/metricAlerts@2018-03-01' = if (!empty(frontDoorProfileName)) {
  name: 'alert-${name}-edge-5xx'
  location: 'global'
  tags: tags
  properties: {
    description: 'More than 5% of Front Door responses were 5xx over 5 minutes.'
    severity: 1
    enabled: true
    scopes: [frontDoor.id]
    evaluationFrequency: 'PT1M'
    windowSize: 'PT5M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'Percentage5XX'
          metricNamespace: 'Microsoft.Cdn/profiles'
          metricName: 'Percentage5XX'
          operator: 'GreaterThan'
          threshold: 5
          timeAggregation: 'Average'
        }
      ]
    }
    actions: actions
  }
}

resource wafBlocks 'Microsoft.Insights/metricAlerts@2018-03-01' = if (!empty(frontDoorProfileName)) {
  name: 'alert-${name}-waf-blocks'
  location: 'global'
  tags: tags
  properties: {
    description: 'Front Door rate limits blocked more than 500 requests in 5 minutes (a flood, or limits too tight).'
    severity: 3
    enabled: true
    scopes: [frontDoor.id]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT5M'
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          criterionType: 'StaticThresholdCriterion'
          name: 'WafBlocks'
          metricNamespace: 'Microsoft.Cdn/profiles'
          metricName: 'WebApplicationFirewallRequestCount'
          operator: 'GreaterThan'
          threshold: 500
          timeAggregation: 'Total'
          dimensions: [
            {
              name: 'Action'
              operator: 'Include'
              values: ['Block']
            }
          ]
        }
      ]
    }
    actions: actions
  }
}

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = if (monthlyBudget > 0 && !empty(budgetStartDate)) {
  name: 'budget-${name}'
  properties: {
    category: 'Cost'
    amount: monthlyBudget
    timeGrain: 'Monthly'
    timePeriod: {
      startDate: budgetStartDate
    }
    notifications: {
      actual80: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 80
        thresholdType: 'Actual'
        contactEmails: [alertEmail]
        contactGroups: [actionGroup.id]
      }
      forecast100: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 100
        thresholdType: 'Forecasted'
        contactEmails: [alertEmail]
        contactGroups: [actionGroup.id]
      }
    }
  }
}
