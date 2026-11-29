package cn.szzxai.sytime.android

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SytimeUiTests {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    @Test
    fun homeAndPrimaryTabsWork() {
        rule.onNodeWithText("苏州中学最大的校园信息平台").assertIsDisplayed()
        rule.onNodeWithText("走进苏中").assertIsDisplayed()

        // Switch to Campus tab
        rule.onNodeWithText("校园").performClick()
        rule.waitUntil(10_000L) {
            rule.onAllNodesWithText("2.5D").fetchSemanticsNodes().isNotEmpty()
        }
        rule.onNodeWithText("2.5D").assertIsDisplayed()
        rule.onNodeWithText("2D").assertIsDisplayed()
        rule.onNodeWithText("实验性").assertIsDisplayed()

        // Open directory and search alias 量子馆 -> 政道楼
        rule.onNodeWithContentDescription("地点目录").performClick()
        rule.waitUntil(5_000L) {
            rule.onAllNodesWithText("地点目录").fetchSemanticsNodes().isNotEmpty()
        }
        rule.onNodeWithText("寻找校园里的一个地方（如：政道楼 / 量子馆）").performTextInput("量子馆")
        rule.waitUntil(5_000L) {
            rule.onAllNodesWithText("政道楼").fetchSemanticsNodes().isNotEmpty()
        }
        rule.onAllNodesWithText("政道楼").onFirst().assertIsDisplayed()
    }

    @Test
    fun twoStepLoginConsentEnforced() {
        rule.onNodeWithText("我的").performClick()
        rule.onNodeWithText("登录").performClick()
        rule.waitUntil(5_000L) {
            rule.onAllNodesWithText("使用账号密码登录").fetchSemanticsNodes().isNotEmpty()
        }

        // Step 1: clicking password login without consent blocks navigation and displays hint
        rule.onNodeWithText("使用账号密码登录").performClick()
        rule.onNodeWithText("请先阅读并同意用户协议和隐私政策。").assertIsDisplayed()

        // Check consent -> advance to Step 2
        rule.onNodeWithContentDescription("我已阅读并同意用户协议和隐私政策").performClick()
        rule.onNodeWithText("使用账号密码登录").performClick()

        // Step 2: starts unchecked again
        rule.onNodeWithText("账号密码登录").assertIsDisplayed()
        rule.onNodeWithText("用户名").performTextInput("ios_student")
        rule.onNodeWithText("密码").performTextInput("CampusTest2026")
        rule.onAllNodesWithText("登录").onLast().performClick()
        rule.onNodeWithText("请先阅读并同意用户协议和隐私政策。").assertIsDisplayed()
    }
}
