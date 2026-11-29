package cn.szzxai.sytime.android

import android.app.Application
import cn.szzxai.sytime.android.core.AppState

class SytimeApplication : Application() {
    lateinit var appState: AppState
        private set

    override fun onCreate() {
        super.onCreate()
        appState = AppState(applicationContext)
    }
}
