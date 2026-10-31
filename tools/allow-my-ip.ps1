<#
.SYNOPSIS
    Adds the current public IP to the PeopleHub Azure SQL firewall (run when the network changes).
.EXAMPLE
    .\tools\allow-my-ip.ps1
#>
param(
    [string]$ResourceGroup = 'rg-peoplehub-dev',
    [string]$Server = 'peoplehub-sql-se-x5dtip'
)

$ErrorActionPreference = 'Stop'
$ip = Invoke-RestMethod -Uri 'https://api.ipify.org' -TimeoutSec 15
$name = "AllowClientIp-$(Get-Date -Format yyyyMMdd)-$($ip -replace '\.', '-')"
az sql server firewall-rule create --resource-group $ResourceGroup --server $Server --name $name `
    --start-ip-address $ip --end-ip-address $ip --query "{name:name, ip:startIpAddress}" -o table
