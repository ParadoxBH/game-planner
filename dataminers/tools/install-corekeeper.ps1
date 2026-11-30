<#
  Instala o minerador do Core Keeper como mod local do carregador oficial do jogo (PugMod):
  CoreKeeper_Data\StreamingAssets\Mods\GamePlannerCoreKeeper\ com o ModManifest.json e as duas DLLs.

  Compile antes:
    dotnet build mods\GamePlannerCoreKeeper\GamePlannerCoreKeeper.csproj -c Release

  O jogo relê a pasta quando o ModManifest.json muda, mas DLL já carregada só troca reiniciando o jogo.
  -Remove apaga a pasta do mod.
#>
param(
    [string]$CoreKeeper = "F:\SteamLibrary\steamapps\common\Core Keeper",
    [switch]$Remove
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$target = Join-Path $CoreKeeper "CoreKeeper_Data\StreamingAssets\Mods\GamePlannerCoreKeeper"

if ($Remove) {
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
    Write-Host "Removido: $target"
    return
}

$files = @(
    (Join-Path $root "bin\ParadoxBH.GamePlanner.Core.dll"),
    (Join-Path $root "bin\ParadoxBH.GamePlanner.CoreKeeper.dll"),
    (Join-Path $root "mods\GamePlannerCoreKeeper\ModManifest.json")
)
foreach ($file in $files) {
    if (-not (Test-Path $file)) { throw "Não encontrado: $file (compilou?)" }
}

New-Item -ItemType Directory -Force $target | Out-Null
foreach ($file in $files) { Copy-Item $file $target -Force }
Write-Host "Instalado em $target"
