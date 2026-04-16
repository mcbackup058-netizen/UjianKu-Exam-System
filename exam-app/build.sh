#!/bin/bash
# ===================================================
# UjianKu - Build Script
# Aplikasi Mobile Ujian Online Berbasis Firebase
# ===================================================

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}======================================${NC}"
echo -e "${BLUE}  UjianKu - Build & Setup Script${NC}"
echo -e "${BLUE}======================================${NC}"
echo ""

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Check prerequisites
check_prerequisites() {
    echo -e "${YELLOW}[1/5] Checking prerequisites...${NC}"
    
    # Node.js
    if command -v node &> /dev/null; then
        NODE_VERSION=$(node -v)
        echo -e "  ${GREEN}Node.js: $NODE_VERSION${NC}"
    else
        echo -e "  ${RED}Node.js not found. Install from https://nodejs.org${NC}"
        exit 1
    fi

    # npm
    if command -v npm &> /dev/null; then
        NPM_VERSION=$(npm -v)
        echo -e "  ${GREEN}npm: $NPM_VERSION${NC}"
    else
        echo -e "  ${RED}npm not found${NC}"
        exit 1
    fi

    # Java JDK
    if command -v java &> /dev/null; then
        JAVA_VERSION=$(java -version 2>&1 | head -1)
        echo -e "  ${GREEN}Java: $JAVA_VERSION${NC}"
    else
        echo -e "  ${RED}Java JDK not found. Install JDK 17+${NC}"
        exit 1
    fi

    # Android SDK (check ANDROID_HOME)
    if [ -n "$ANDROID_HOME" ] && [ -d "$ANDROID_HOME" ]; then
        echo -e "  ${GREEN}Android SDK: $ANDROID_HOME${NC}"
    else
        echo -e "  ${YELLOW}ANDROID_HOME not set. Capacitor will use default paths.${NC}"
    fi

    # Gradle
    if command -v gradle &> /dev/null; then
        GRADLE_VERSION=$(gradle -v | grep "Gradle" | head -1)
        echo -e "  ${GREEN}Gradle: $GRADLE_VERSION${NC}"
    fi

    echo ""
}

# Install npm dependencies
install_dependencies() {
    echo -e "${YELLOW}[2/5] Installing npm dependencies...${NC}"
    cd "$PROJECT_DIR"
    npm install
    echo -e "  ${GREEN}Dependencies installed${NC}"
    echo ""
}

# Initialize Capacitor
init_capacitor() {
    echo -e "${YELLOW}[3/5] Setting up Capacitor...${NC}"
    cd "$PROJECT_DIR"
    
    # Add Capacitor Android platform if not exists
    if [ ! -d "android" ]; then
        echo "  Adding Android platform..."
        npx cap add android
    fi

    # Sync web assets
    echo "  Syncing web assets to Android..."
    npx cap sync android
    
    echo -e "  ${GREEN}Capacitor ready${NC}"
    echo ""
}

# Configure Firebase
configure_firebase() {
    echo -e "${YELLOW}[4/5] Firebase configuration...${NC}"
    
    if [ ! -f "$PROJECT_DIR/android/app/google-services.json" ]; then
        echo -e "  ${YELLOW}google-services.json not found in android/app/${NC}"
        echo -e "  ${YELLOW}Please download it from Firebase Console and place it there.${NC}"
        echo -e "  ${YELLOW}Steps:${NC}"
        echo -e "    1. Go to https://console.firebase.google.com"
        echo -e "    2. Create/select project"
        echo -e "    3. Add Android app with package: com.examapp"
        echo -e "    4. Download google-services.json"
        echo -e "    5. Place in: android/app/google-services.json"
        echo ""
    else
        echo -e "  ${GREEN}google-services.json found${NC}"
    fi

    echo ""
}

# Build Android
build_android() {
    echo -e "${YELLOW}[5/5] Building Android APK...${NC}"
    cd "$PROJECT_DIR/android"

    # Create local.properties if not exists
    if [ ! -f "local.properties" ]; then
        echo "sdk.dir=$ANDROID_HOME" > local.properties
        if [ -z "$ANDROID_HOME" ]; then
            echo "sdk.dir=$HOME/Android/Sdk" > local.properties
        fi
    fi

    # Build debug APK
    echo "  Building debug APK..."
    ./gradlew assembleDebug

    echo ""
    echo -e "${GREEN}======================================${NC}"
    echo -e "${GREEN}  Build Complete!${NC}"
    echo -e "${GREEN}======================================${NC}"
    echo ""
    echo -e "  Debug APK: ${BLUE}android/app/build/outputs/apk/debug/app-debug.apk${NC}"
    echo ""
}

# Build Release APK (requires signing config)
build_release() {
    echo -e "${YELLOW}Building Release APK...${NC}"
    cd "$PROJECT_DIR/android"

    if [ ! -f "keystore.properties" ]; then
        echo -e "  ${RED}keystore.properties not found${NC}"
        echo -e "  ${YELLOW}Create it from keystore.properties.example and generate a keystore:${NC}"
        echo -e "    keytool -genkey -v -keystore release-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias examapp"
        exit 1
    fi

    echo "  Building release APK..."
    ./gradlew assembleRelease

    echo ""
    echo -e "${GREEN}======================================${NC}"
    echo -e "${GREEN}  Release Build Complete!${NC}"
    echo -e "${GREEN}======================================${NC}"
    echo ""
    echo -e "  Release APK: ${BLUE}android/app/build/outputs/apk/release/app-release.apk${NC}"
    echo ""
}

# Show help
show_help() {
    echo "Usage: ./build.sh [command]"
    echo ""
    echo "Commands:"
    echo "  setup     - Full setup (prerequisites + install + init + configure)"
    echo "  build     - Build debug APK"
    echo "  release   - Build signed release APK (requires keystore.properties)"
    echo "  sync      - Sync web assets to Android"
    echo "  open      - Open Android project in Android Studio"
    echo "  help      - Show this help"
    echo ""
}

# Main
case "${1:-setup}" in
    setup)
        check_prerequisites
        install_dependencies
        init_capacitor
        configure_firebase
        build_android
        ;;
    build)
        check_prerequisites
        build_android
        ;;
    release)
        check_prerequisites
        build_release
        ;;
    sync)
        cd "$PROJECT_DIR"
        npx cap sync android
        ;;
    open)
        cd "$PROJECT_DIR"
        npx cap open android
        ;;
    help|--help|-h)
        show_help
        ;;
    *)
        echo "Unknown command: $1"
        show_help
        exit 1
        ;;
esac
