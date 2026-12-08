& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $base = 'https://api.cloudflare.com/client/v4/accounts/eed15badbab3b6e1891fd8dcf0af4c99'
    $projectPath = 'pages/projects/seo-tool'
    $branch = 'feature/seo-pro-v2-mcp'

    function Read-Secret($prompt) {
        $secret = Read-Host $prompt -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
        try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
        finally {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
            $secret.Dispose()
        }
    }

    function Invoke-Cf($method, $path, $body = $null) {
        $request = @{
            Uri = "$base/$path"
            Method = $method
            Headers = $headers
            MaximumRedirection = 0
            TimeoutSec = 45
        }
        if ($null -ne $body) {
            $request.ContentType = 'application/json'
            $request.Body = ConvertTo-Json -InputObject $body -Depth 20 -Compress
        }
        try { $response = Invoke-RestMethod @request }
        catch {
            $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'connection error' }
            throw "Cloudflare request failed ($code) at $path"
        }
        if (-not $response.success) { throw "Cloudflare rejected $path" }
        $response.result
    }

    $headers = @{ Authorization = 'Bearer ' + (Read-Secret 'Cloudflare API token') }
    try {
        $project = Invoke-Cf GET $projectPath
        $preview = $project.deployment_configs.preview
        if ($project.subdomain -ne 'seo-tool-dme.pages.dev' -or $project.production_branch -ne 'main' -or
            -not $preview.d1_databases.SEO_DB.id -or -not $preview.env_vars.ACCESS_AUD.value -or
            $preview.env_vars.DATAFORSEO_ENABLED.value -ne 'false') {
            throw 'Unexpected Pages project or missing isolated Preview configuration.'
        }

        $branchQuery = [uri]::EscapeDataString($branch)
        $deployments = Invoke-Cf GET "$projectPath/deployments?env=preview&branch=$branchQuery&per_page=5"
        $deployment = $deployments | Where-Object {
            $_.environment -eq 'preview' -and $_.deployment_trigger.metadata.branch -eq $branch
        } | Select-Object -First 1
        if (-not $deployment.id -or $deployment.latest_stage.status -ne 'success') {
            throw 'The reviewed preview branch must have a successful deployment first.'
        }

        $login = Read-Secret 'DataForSEO API login'
        $password = Read-Secret 'DataForSEO API password'
        if (-not $login -or -not $password) { throw 'Both DataForSEO credentials are required.' }
        $expires = [DateTime]::UtcNow.AddMinutes(45).ToString("yyyy-MM-dd'T'HH:mm:ss'Z'")
        $productionBefore = ConvertTo-Json -InputObject $project.deployment_configs.production -Depth 30 -Compress
        $null = Invoke-Cf PATCH $projectPath @{ deployment_configs = @{ preview = @{ env_vars = @{
            DATAFORSEO_TEST_LOGIN = @{ type = 'secret_text'; value = $login }
            DATAFORSEO_TEST_PASSWORD = @{ type = 'secret_text'; value = $password }
            DATAFORSEO_TEST_UNTIL = @{ type = 'plain_text'; value = $expires }
        } } } }
        $login = $password = $null

        $updated = Invoke-Cf GET $projectPath
        $productionAfter = ConvertTo-Json -InputObject $updated.deployment_configs.production -Depth 30 -Compress
        $settings = $updated.deployment_configs.preview
        if ($productionAfter -cne $productionBefore -or $updated.production_branch -ne 'main' -or
            $settings.d1_databases.SEO_DB.id -ne $preview.d1_databases.SEO_DB.id -or
            $settings.env_vars.ACCESS_AUD.value -ne $preview.env_vars.ACCESS_AUD.value -or
            $settings.env_vars.DATAFORSEO_ENABLED.value -ne 'false' -or
            $settings.env_vars.DATAFORSEO_TEST_LOGIN.type -ne 'secret_text' -or
            $settings.env_vars.DATAFORSEO_TEST_PASSWORD.type -ne 'secret_text' -or
            $settings.env_vars.DATAFORSEO_TEST_UNTIL.value -ne $expires) {
            throw 'Configuration verification failed. Preview redeployment skipped.'
        }
        $retry = Invoke-Cf POST "$projectPath/deployments/$($deployment.id)/retry"
        [pscustomobject]@{
            PreviewUrl = $retry.url
            DeploymentId = $retry.id
            BuildStatus = $retry.latest_stage.status
            ExpiresUtc = $expires
        } | ConvertTo-Json
    } finally {
        $login = $password = $null
        $headers.Clear()
    }
}
