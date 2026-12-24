import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// API base URL and token come from apps/android/local.properties (git-ignored).
// Missing values still build; the app then shows the "Can't reach the server." toast.
val localProps = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

// The build number goes up by one on every publish (publish.mjs). Android only installs
// an update whose number is higher than the installed one.
val buildNumber = Properties().apply {
    rootProject.file("version.properties").inputStream().use { load(it) }
}.getProperty("versionCode").trim().toInt()

// One permanent signing key, set in local.properties. Android only accepts an update signed
// with the same key as the installed app, so debug and release builds both use it.
val keyStore = localProps.getProperty("fudd.storeFile")?.let { rootProject.file(it) }?.takeIf { it.exists() }

fun quoted(value: String): String =
    "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

android {
    namespace = "app.fudd"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.fudd"
        minSdk = 26
        targetSdk = 36
        versionCode = buildNumber
        versionName = "1.$buildNumber"

        buildConfigField("String", "API_BASE_URL", quoted(localProps.getProperty("fudd.apiBaseUrl", "")))
        buildConfigField("String", "API_TOKEN", quoted(localProps.getProperty("fudd.apiToken", "")))
    }

    signingConfigs {
        if (keyStore != null) {
            create("fudd") {
                storeFile = keyStore
                storePassword = localProps.getProperty("fudd.storePassword", "")
                keyAlias = localProps.getProperty("fudd.keyAlias", "fudd")
                keyPassword = localProps.getProperty("fudd.keyPassword", localProps.getProperty("fudd.storePassword", ""))
            }
        }
    }

    buildTypes {
        debug {
            if (keyStore != null) signingConfig = signingConfigs.getByName("fudd")
        }
        release {
            // R8 on: Compose is much slower without it (scrolling most of all).
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            if (keyStore != null) signingConfig = signingConfigs.getByName("fudd")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        warningsAsErrors = false
        abortOnError = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
    implementation(libs.okhttp)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
}
