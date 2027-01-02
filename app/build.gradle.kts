import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

/** The Play upload key's details, from keystore.properties at the project root, or null without one. */
val uploadKey: Properties? = rootProject.file("keystore.properties").takeIf { it.exists() }?.let { file ->
    Properties().apply { file.inputStream().use { load(it) } }
}

android {
    namespace = "com.mesbesn.anchor"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.mesbesn.anchor"
        minSdk = 26
        targetSdk = 36
        // The release workflow (.github/workflows/android-release.yml) sets
        // both from its run number, so every upload is higher than the last
        // without anyone editing this file. Local builds use the numbers here.
        versionCode = System.getenv("ANCHOR_VERSION_CODE")?.toIntOrNull() ?: 7
        versionName = System.getenv("ANCHOR_VERSION_NAME") ?: "0.7"

        // Room writes a JSON snapshot of each schema version here, so future
        // migrations are checked against the shape that actually shipped
        // rather than against what the version number claims.
        ksp {
            arg("room.schemaLocation", "$projectDir/schemas")
        }
    }

    signingConfigs {
        if (uploadKey != null) {
            create("upload") {
                storeFile = rootProject.file(uploadKey.getProperty("storeFile"))
                storePassword = uploadKey.getProperty("storePassword")
                keyAlias = uploadKey.getProperty("keyAlias")
                keyPassword = uploadKey.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            // Signed with the Play upload key when keystore.properties is
            // present (see keystore.properties.example; neither it nor the key
            // is ever committed). Without it the build falls back to the debug
            // key, which installs on your own phone but Play will refuse.
            // In the release workflow a missing key is a failure, not a quiet
            // fallback to the debug key that Play would reject after the build.
            if (uploadKey == null && System.getenv("ANCHOR_REQUIRE_UPLOAD_KEY") == "1") {
                throw GradleException("keystore.properties is missing: the release workflow could not restore the upload key.")
            }
            signingConfig = if (uploadKey != null) signingConfigs.getByName("upload") else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }

    // The bundled text recogniser ships native code for four processor types,
    // which is four times more than any one device can use and most of a 43 MB
    // install. The phone and the emulator on an Apple Silicon Mac are both
    // arm64; x86_64 is here only for an Intel machine. Install the APK matching
    // the target: app-arm64-v8a-release.apk is the one for the phone.
    splits {
        abi {
            // Off for an App Bundle: Play splits a bundle by processor itself,
            // and AGP refuses to build a bundle with these splits on.
            isEnable = gradle.startParameter.taskNames.none { it.contains("bundle", ignoreCase = true) }
            reset()
            include("arm64-v8a", "x86_64")
            isUniversalApk = false
        }
    }

    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.09.02")
    implementation(composeBom)

    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.6")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.6")

    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.navigation:navigation-compose:2.8.1")

    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    ksp("androidx.room:room-compiler:2.6.1")

    implementation("androidx.datastore:datastore-preferences:1.1.1")

    // A periodic heartbeat under the review alarm. WorkManager keeps its own
    // schedule across reboots and process kills, which a single alarm does not.
    implementation("androidx.work:work-runtime-ktx:2.9.1")

    // Only used to display the profile picture uploaded via the companion
    // website (a remote URL) — everything else in the app stays local.
    implementation("io.coil-kt:coil-compose:2.7.0")

    // Bundled model — ships inside the APK, so recognition never touches the
    // network. Keeps the scan feature consistent with the app's offline design.
    implementation("com.google.mlkit:text-recognition:16.0.1")

    // The home-screen money widget. Compose-style API over RemoteViews.
    implementation("androidx.glance:glance-appwidget:1.1.0")

    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.compose.ui:ui-tooling-preview")

    // Plain JVM tests: the schedule ladder and the restore-by-replay logic are
    // pure functions of the review log, so they need no device and no Room.
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.8.1")
    // The real org.json for unit tests (android.jar only has stubs): the Goals parser test.
    testImplementation("org.json:json:20240303")
}
