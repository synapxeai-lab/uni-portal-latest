-- CreateEnum
CREATE TYPE "StudentDocumentType" AS ENUM ('PHOTO', 'CNIC_FRONT', 'CNIC_BACK', 'MATRIC', 'INTERMEDIATE', 'DEGREE', 'DOMICILE', 'CHARACTER_CERTIFICATE', 'OTHER');

-- CreateTable
CREATE TABLE "StudentDocument" (
    "id" UUID NOT NULL,
    "studentId" INTEGER NOT NULL,
    "type" "StudentDocumentType" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentFile" (
    "id" UUID NOT NULL,
    "assessmentId" INTEGER NOT NULL,
    "enrollmentId" INTEGER,
    "uploadedById" UUID,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudentDocument_storageKey_key" ON "StudentDocument"("storageKey");

-- CreateIndex
CREATE INDEX "StudentDocument_studentId_idx" ON "StudentDocument"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentFile_storageKey_key" ON "AssessmentFile"("storageKey");

-- CreateIndex
CREATE INDEX "AssessmentFile_assessmentId_idx" ON "AssessmentFile"("assessmentId");

-- CreateIndex
CREATE INDEX "AssessmentFile_enrollmentId_idx" ON "AssessmentFile"("enrollmentId");

-- AddForeignKey
ALTER TABLE "StudentDocument" ADD CONSTRAINT "StudentDocument_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentFile" ADD CONSTRAINT "AssessmentFile_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentFile" ADD CONSTRAINT "AssessmentFile_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentFile" ADD CONSTRAINT "AssessmentFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
