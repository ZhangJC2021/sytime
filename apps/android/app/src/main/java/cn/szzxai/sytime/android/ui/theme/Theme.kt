package cn.szzxai.sytime.android.ui.theme

import android.app.Activity
import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cn.szzxai.sytime.android.core.AppearanceMode

// Suzhou Green & Warm Stone-Paper Material 3 Expressive Tonal Palette
private val SytimeLightColors = lightColorScheme(
    primary = Color(0xFF1B7F4B),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFA8F2C2),
    onPrimaryContainer = Color(0xFF002110),
    secondary = Color(0xFF4A6353),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFCCE9D4),
    onSecondaryContainer = Color(0xFF072013),
    tertiary = Color(0xFF3F6836),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFD8F3BE),
    onTertiaryContainer = Color(0xFF0A2104),
    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFDAD6),
    onErrorContainer = Color(0xFF410002),
    background = Color(0xFFF7FAF4),
    onBackground = Color(0xFF181D19),
    surface = Color(0xFFF7FAF4),
    onSurface = Color(0xFF181D19),
    surfaceVariant = Color(0xFFDDE5DC),
    onSurfaceVariant = Color(0xFF414942),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF1F5EE),
    surfaceContainer = Color(0xFFECEFE8),
    surfaceContainerHigh = Color(0xFFE6EAE2),
    surfaceContainerHighest = Color(0xFFE0E4DC),
    outline = Color(0xFF717971),
    outlineVariant = Color(0xFFC1C9C0),
)

private val SytimeDarkColors = darkColorScheme(
    primary = Color(0xFF6BD19A),
    onPrimary = Color(0xFF00391D),
    primaryContainer = Color(0xFF00522C),
    onPrimaryContainer = Color(0xFFA8F2C2),
    secondary = Color(0xFFB1CCB9),
    onSecondary = Color(0xFF1D3527),
    secondaryContainer = Color(0xFF334C3C),
    onSecondaryContainer = Color(0xFFCCE9D4),
    tertiary = Color(0xFFA6D38A),
    onTertiary = Color(0xFF14380C),
    tertiaryContainer = Color(0xFF284F20),
    onTertiaryContainer = Color(0xFFD8F3BE),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF93000A),
    onErrorContainer = Color(0xFFFFDAD6),
    background = Color(0xFF101511),
    onBackground = Color(0xFFE0E4DC),
    surface = Color(0xFF101511),
    onSurface = Color(0xFFE0E4DC),
    surfaceVariant = Color(0xFF414942),
    onSurfaceVariant = Color(0xFFC1C9C0),
    surfaceContainerLowest = Color(0xFF0B0F0C),
    surfaceContainerLow = Color(0xFF181D19),
    surfaceContainer = Color(0xFF1C211D),
    surfaceContainerHigh = Color(0xFF262C27),
    surfaceContainerHighest = Color(0xFF313732),
    outline = Color(0xFF8B938B),
    outlineVariant = Color(0xFF414942),
)

val SytimeShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

val SytimeTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 34.sp,
        lineHeight = 42.sp,
        letterSpacing = (-0.5).sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 30.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.25).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 32.sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 28.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 27.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 23.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp,
        lineHeight = 25.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 21.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 18.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 15.sp,
    ),
)

/**
 * Traditional Suzhou palette for user title badges (light/dark adaptive).
 */
fun titleHueColors(hue: String, dark: Boolean): Pair<Color, Color> = when (hue) {
    "teal" -> if (dark) Color(0xFF1A3A3A) to Color(0xFF7FD5D0) else Color(0xFFD6F0EE) to Color(0xFF0E5350)
    "vermilion" -> if (dark) Color(0xFF47201A) to Color(0xFFFFB2A3) else Color(0xFFFDE2DC) to Color(0xFF9C2C1C)
    "ochre" -> if (dark) Color(0xFF3E2D13) to Color(0xFFF0C67F) else Color(0xFFF9EAD1) to Color(0xFF7E5210)
    "bamboo" -> if (dark) Color(0xFF1C3A24) to Color(0xFF8CD99B) else Color(0xFFDDF3E1) to Color(0xFF1E5D2D)
    "wisteria" -> if (dark) Color(0xFF33264A) to Color(0xFFD2BDF9) else Color(0xFFECE4FA) to Color(0xFF56388A)
    "indigo" -> if (dark) Color(0xFF1E2D4C) to Color(0xFFA7C4FB) else Color(0xFFDCE7FA) to Color(0xFF214284)
    "rose" -> if (dark) Color(0xFF471F2F) to Color(0xFFFFB0CD) else Color(0xFFFBE0EA) to Color(0xFF8E244D)
    "stone" -> if (dark) Color(0xFF2F3330) to Color(0xFFC5CBC6) else Color(0xFFE7EAE8) to Color(0xFF49524B)
    else -> if (dark) Color(0xFF1A3A3A) to Color(0xFF7FD5D0) else Color(0xFFD6F0EE) to Color(0xFF0E5350)
}

@Composable
fun SytimeTheme(
    appearance: AppearanceMode = AppearanceMode.SYSTEM,
    useDynamicColor: Boolean = false,
    content: @Composable () -> Unit,
) {
    val darkTheme = when (appearance) {
        AppearanceMode.SYSTEM -> isSystemInDarkTheme()
        AppearanceMode.LIGHT -> false
        AppearanceMode.DARK -> true
    }
    val context = LocalContext.current
    val colorScheme: ColorScheme = when {
        useDynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> SytimeDarkColors
        else -> SytimeLightColors
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            val insetsController = WindowCompat.getInsetsController(window, view)
            insetsController.isAppearanceLightStatusBars = !darkTheme
            insetsController.isAppearanceLightNavigationBars = !darkTheme
        }
    }

    MaterialExpressiveTheme(
        colorScheme = colorScheme,
        motionScheme = MotionScheme.expressive(),
        shapes = SytimeShapes,
        typography = SytimeTypography,
        content = content,
    )
}
