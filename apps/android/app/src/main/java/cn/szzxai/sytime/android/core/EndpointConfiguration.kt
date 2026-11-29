package cn.szzxai.sytime.android.core

import cn.szzxai.sytime.android.BuildConfig
import java.net.URI

object EndpointConfiguration {
    fun validated(input: String, allowDebugHttp: Boolean = BuildConfig.DEBUG): String? {
        val trimmed = input.trim().trimEnd('/')
        if (trimmed.isEmpty()) return null
        val uri = runCatching { URI(trimmed) }.getOrNull() ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        val host = uri.host?.lowercase() ?: return null
        if (host.isEmpty()) return null
        if (!uri.userInfo.isNullOrEmpty()) return null
        if (!uri.rawQuery.isNullOrEmpty() || !uri.rawFragment.isNullOrEmpty()) return null
        val path = uri.rawPath.orEmpty()
        if (path.isNotEmpty() && path != "/") return null

        val allowed = if (allowDebugHttp) {
            scheme == "https" || (scheme == "http" && isLocalHost(host))
        } else {
            scheme == "https"
        }
        if (!allowed) return null

        val portPart = if (uri.port != -1) ":${uri.port}" else ""
        return "$scheme://$host$portPart"
    }

    fun isLocalHost(host: String): Boolean {
        if (host == "localhost" || host == "127.0.0.1" || host == "10.0.2.2" || host == "10.0.3.2") return true
        if (host.endsWith(".local") || host.startsWith("192.168.") || host.startsWith("10.")) return true
        val parts = host.split('.')
        if (parts.size == 4 && parts[0] == "172") {
            val second = parts[1].toIntOrNull() ?: return false
            if (second in 16..31) return true
        }
        return false
    }
}
