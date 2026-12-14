-- CreateTable
CREATE TABLE "ProfessionalProfile" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'portfolio',
    "displayName" TEXT,
    "professionalTitle" TEXT,
    "shortBio" TEXT,
    "biography" TEXT,
    "location" TEXT,
    "publicEmail" TEXT,
    "publicPhone" TEXT,
    "whatsapp" TEXT,
    "availability" TEXT NOT NULL DEFAULT 'UNSPECIFIED',
    "availabilityMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProfessionalProfile_singleton" CHECK ("id" = 'portfolio')
);

-- CreateTable
CREATE TABLE "SiteSettings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'portfolio',
    "siteName" TEXT,
    "siteDescription" TEXT,
    "heroTitle" TEXT,
    "heroSubtitle" TEXT,
    "heroEyebrow" TEXT,
    "aboutTitle" TEXT,
    "projectsTitle" TEXT,
    "servicesTitle" TEXT,
    "contactTitle" TEXT,
    "contactDescription" TEXT,
    "footerText" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SiteSettings_singleton" CHECK ("id" = 'portfolio')
);

-- CreateTable
CREATE TABLE "SocialLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "platform" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "isVisible" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "isVisible" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
