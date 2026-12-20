import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileUp, CheckCircle2, AlertCircle, Sparkles } from "lucide-react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { DocumentViewer } from "../../components/common/DocumentViewer";
import { useAuth } from "../../context/AuthContext";
import { aiService, dbService, storageService } from "../../services";
import type { StoredFileResult } from "../../services/interfaces";
import type { Department, RiskLevel, SafeUser } from "../../types/domain";

export function LabUploadPage() {
  const { user, modePath } = useAuth();
  const navigate = useNavigate();

  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<SafeUser[]>([]);

  const [patientName, setPatientName] = useState("");
  const [uniqueFileNumber, setUniqueFileNumber] = useState("");
  const [departmentId, setDepartmentId] = useState("dept_cardiology");
  const [assignedDoctorId, setAssignedDoctorId] = useState("");
  const [riskLevel, setRiskLevel] = useState<RiskLevel>("Medium Risk");
  const [laboratorySummary, setLaboratorySummary] = useState("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [storedFile, setStoredFile] = useState<StoredFileResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [processingStage, setProcessingStage] = useState<string | null>(null);
  const [groqConfigured, setGroqConfigured] = useState<boolean | null>(null);
  const [groqModel, setGroqModel] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([dbService.getDepartments(), dbService.getDoctors()]).then(
      ([depts, docs]) => {
        const clinicalDepts = depts.filter((d) => d.id !== "dept_admin");
        setDepartments(clinicalDepts);
        const activeDocs = docs.filter((d) => d.status === "active");
        setDoctors(activeDocs);
        if (activeDocs.length > 0) {
          const matching = activeDocs.find((d) => d.departmentId === "dept_cardiology");
          setAssignedDoctorId(matching?.id ?? activeDocs[0].id);
        }
      }
    );

    void fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { aiConfigured?: boolean; groqModel?: string } | null) => {
        if (data && typeof data.aiConfigured === "boolean") {
          setGroqConfigured(data.aiConfigured);
        }
        if (data && typeof data.groqModel === "string") {
          setGroqModel(data.groqModel);
        }
      })
      .catch(() => {
        setGroqConfigured(null);
      });
  }, []);

  const handleDepartmentChange = (nextDeptId: string) => {
    setDepartmentId(nextDeptId);
    const matchingDoctor = doctors.find((d) => d.departmentId === nextDeptId);
    if (matchingDoctor) {
      setAssignedDoctorId(matchingDoctor.id);
    }
  };

  const handleFileSelected = async (file: File | null) => {
    setFileError(null);
    setStoredFile(null);
    setSelectedFile(file);
    setUploadProgress(0);

    if (!file) return;

    const validation = storageService.validateFile(file);
    if (!validation.valid) {
      setFileError(validation.error ?? "Invalid file.");
      setSelectedFile(null);
      return;
    }

    try {
      const result = await storageService.uploadReportFile(file, (pct) => {
        setUploadProgress(pct);
      });
      setStoredFile(result);
    } catch (err: unknown) {
      setFileError(err instanceof Error ? err.message : "Failed to load report file.");
      setSelectedFile(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!patientName.trim()) {
      setFormError("Patient Name is required.");
      return;
    }
    if (!uniqueFileNumber.trim()) {
      setFormError("Unique Patient File Number is required.");
      return;
    }
    if (!storedFile) {
      setFormError("Please upload a valid PDF, PNG, or JPG/JPEG medical report file.");
      return;
    }
    if (!departmentId) {
      setFormError("Destination Department is required.");
      return;
    }
    if (!assignedDoctorId) {
      setFormError("Please select an Assigned Doctor.");
      return;
    }
    if (!laboratorySummary.trim()) {
      setFormError("Short Laboratory Summary is required.");
      return;
    }
    if (!user) return;

    setSubmitting(true);
    setProcessingStage(
      groqConfigured
        ? "Running server-side OCR extraction & Groq AI medical report analysis..."
        : "Running server-side OCR extraction & rule-based fallback analysis..."
    );

    try {
      const dept = departments.find((d) => d.id === departmentId);
      const uploadedAt = new Date().toISOString();

      const aiAnalysis = await aiService.analyzeReport({
        fileName: storedFile.fileName,
        mimeType: storedFile.fileType,
        dataUrl: storedFile.previewUrl,
        departmentName: dept?.name ?? "General",
        labRiskLevel: riskLevel,
        laboratorySummary: laboratorySummary.trim(),
        uploadedAt,
        isAcknowledged: false,
      });

      setProcessingStage("Saving patient record and doctor assignment...");

      await dbService.createReportBundle(
        {
          patientName: patientName.trim(),
          uniqueFileNumber: uniqueFileNumber.trim(),
          fileName: storedFile.fileName,
          fileType: storedFile.fileType,
          fileSizeBytes: storedFile.fileSizeBytes,
          storageRef: storedFile.storageRef,
          uploadedByUserId: user.id,
          uploadedByName: user.fullName,
          laboratoryName: `${user.departmentName} Laboratory`,
          laboratorySummary: laboratorySummary.trim(),
          departmentId,
          assignedDoctorId,
          riskLevel,
          aiAnalysis,
        },
        user
      );

      navigate(modePath("/lab/records"), { replace: true });
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Failed to submit medical report."
      );
      setSubmitting(false);
      setProcessingStage(null);
    }
  };

  return (
    <DashboardLayout
      pageTitle="Upload Medical Report"
      pageSubtitle="Submit laboratory report documents for OCR extraction, Groq AI analysis, and doctor review"
    >
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Upload Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-6 bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-6 space-y-5"
          noValidate
        >
          <div className="pb-3 border-b border-[#edf4ef] dark:border-[#313840]">
            <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
              Report Submission Details
            </h2>
            <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] mt-0.5">
              Text and test values are extracted from the uploaded PDF or image via
              server-side OCR and analyzed for physician review.
            </p>
            {groqConfigured === true && (
              <p className="text-[11px] font-medium text-[#15803d] dark:text-[#72b58e] mt-1.5">
                Live Engine: Server OCR + Groq AI Analysis ({groqModel ?? "Groq"})
              </p>
            )}
            {groqConfigured === false && (
              <p className="text-[11px] font-medium text-[#946c00] dark:text-[#eab308] mt-1.5">
                Basic Fallback Active: Server OCR + rule-based parsing (configure
                GROQ_API_KEY in backend environment to enable live Groq AI summarisation)
              </p>
            )}
          </div>

          {formError && (
            <div
              role="alert"
              className="p-3 text-xs font-medium text-[#b91c1c] dark:text-[#df8e8e] bg-[#fef2f2] dark:bg-[#2b1e1f] border border-[#fecaca] dark:border-[#4a2e30] rounded-md flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="patient-name"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#c9d0d6] mb-1.5"
              >
                1. Patient Name *
              </label>
              <input
                id="patient-name"
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Jordan Alvarez"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/30 focus:border-[#1e7347] dark:focus:border-[#5fa87f]"
              />
            </div>

            <div>
              <label
                htmlFor="file-number"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#c9d0d6] mb-1.5"
              >
                2. Unique Patient File Number *
              </label>
              <input
                id="file-number"
                type="text"
                value={uniqueFileNumber}
                onChange={(e) => setUniqueFileNumber(e.target.value)}
                placeholder="e.g. MT-2026-4205"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] font-mono focus:outline-none focus:ring-2 focus:ring-[#1e7347]/30 focus:border-[#1e7347] dark:focus:border-[#5fa87f]"
              />
            </div>
          </div>

          {/* 3. File Upload */}
          <div>
            <label
              htmlFor="report-file"
              className="block text-xs font-semibold text-[#14211a] dark:text-[#c9d0d6] mb-1.5"
            >
              3. Upload Medical Report (PDF, PNG, or JPG/JPEG) *
            </label>
            <label
              htmlFor="report-file"
              className="block border border-dashed border-[#8ecba8] dark:border-[#39414a] bg-[#f8fbf9] dark:bg-[#181c20] hover:bg-[#edf7f1] dark:hover:bg-[#262c32] rounded-md p-5 text-center cursor-pointer transition-colors"
            >
              <FileUp className="w-6 h-6 text-[#1e7347] dark:text-[#72b58e] mx-auto mb-2" />
              <span className="block text-xs font-semibold text-[#14211a] dark:text-[#e4e8ec]">
                {selectedFile ? selectedFile.name : "Select medical report file"}
              </span>
              <span className="block text-[11px] text-[#5c6b63] dark:text-[#8b949e] mt-1">
                Accepted formats: PDF, PNG, JPG, JPEG · Maximum 4 MB
              </span>
              <input
                id="report-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>

            {uploadProgress > 0 && uploadProgress < 100 && (
              <div className="mt-2">
                <div className="w-full h-1.5 bg-[#e2ece6] dark:bg-[#262c32] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#1e7347] dark:bg-[#5fa87f] transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#5c6b63] dark:text-[#8b949e] mt-1 tabular-nums">
                  Loading file preview: {uploadProgress}%
                </p>
              </div>
            )}

            {storedFile && (
              <p className="mt-2 text-xs text-[#15803d] dark:text-[#72b58e] flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Ready for submission: {storedFile.fileName} (
                  {(storedFile.fileSizeBytes / 1024).toFixed(1)} KB)
                </span>
              </p>
            )}

            {fileError && (
              <p className="mt-2 text-xs text-[#b91c1c] dark:text-[#df8e8e] font-medium">
                {fileError}
              </p>
            )}
          </div>

          {/* 4 & 5. Department & Doctor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="dept-select"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#c9d0d6] mb-1.5"
              >
                4. Destination Department *
              </label>
              <select
                id="dept-select"
                value={departmentId}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="doctor-select"
                className="block text-xs font-semibold text-[#14211a] dark:text-[#c9d0d6] mb-1.5"
              >
                5. Assigned Doctor *
              </label>
              <select
                id="doctor-select"
                value={assignedDoctorId}
                onChange={(e) => setAssignedDoctorId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec]"
              >
                {doctors.length === 0 ? (
                  <option value="">No active doctors available</option>
                ) : (
                  doctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.fullName} ({doc.departmentName})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* 6. Risk Level */}
          <div>
            <span className="block text-xs font-semibold text-[#14211a] dark:text-[#c9d0d6] mb-2">
              6. Risk Level *
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {(["Good", "Medium Risk", "High Risk"] as RiskLevel[]).map((level) => {
                const selected = riskLevel === level;
                const activeTone =
                  level === "High Risk"
                    ? "border-[#b91c1c] dark:border-[#7a4545] bg-[#fef2f2] dark:bg-[#2b1e1f] text-[#b91c1c] dark:text-[#d97777]"
                    : level === "Medium Risk"
                    ? "border-[#eab308] dark:border-[#a18220] bg-[#fefce8] dark:bg-[#2b2718] text-[#946c00] dark:text-[#eab308]"
                    : "border-[#15803d] dark:border-[#3d634d] bg-[#edf7f1] dark:bg-[#1e2b24] text-[#15803d] dark:text-[#72b58e]";

                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setRiskLevel(level)}
                    className={`py-2.5 px-3 text-xs font-semibold border rounded-md transition-colors ${
                      selected
                        ? activeTone
                        : "border-[#cbd9d0] dark:border-[#39414a] bg-white dark:bg-[#181c20] text-[#47554d] dark:text-[#adb5bd] hover:bg-[#fafdfb] dark:hover:bg-[#262c32]"
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 7. Short Laboratory Summary */}
          <div>
            <label
              htmlFor="lab-summary"
              className="block text-xs font-semibold text-[#14211a] dark:text-[#c9d0d6] mb-1.5"
            >
              7. Short Laboratory Summary *
            </label>
            <textarea
              id="lab-summary"
              rows={3}
              value={laboratorySummary}
              onChange={(e) => setLaboratorySummary(e.target.value)}
              placeholder="Enter concise specimen notes or key observations for the receiving clinician..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#181c20] border border-[#cbd9d0] dark:border-[#39414a] rounded-md text-[#14211a] dark:text-[#e4e8ec] placeholder:text-[#7a8b81] dark:placeholder:text-[#707982] focus:outline-none focus:ring-2 focus:ring-[#1e7347]/30 focus:border-[#1e7347] dark:focus:border-[#5fa87f]"
            />
          </div>

          {processingStage && (
            <div className="p-3 bg-[#edf7f1] dark:bg-[#1e2b24] border border-[#bfe2cd] dark:border-[#2f4a3c] rounded-md text-xs font-medium text-[#15492f] dark:text-[#89bfa0] flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{processingStage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(modePath("/lab/records"))}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-[#47554d] dark:text-[#c9d0d6] border border-[#cbd9d0] dark:border-[#39414a] hover:bg-[#f4faf6] dark:hover:bg-[#2f363e] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1e7347] hover:bg-[#185c39] dark:bg-[#276749] dark:hover:bg-[#20573d] disabled:opacity-60 rounded-md transition-colors"
            >
              {submitting ? "Processing & Saving..." : "Submit Report & Run AI Analysis"}
            </button>
          </div>
        </form>

        {/* Right: Document Preview Before Submission */}
        <section className="xl:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec]">
              Document Preview Before Submission
            </h2>
            <span className="text-xs text-[#5c6b63] dark:text-[#8b949e]">
              Verify legibility prior to doctor assignment
            </span>
          </div>

          {storedFile ? (
            <div className="h-[620px]">
              <DocumentViewer
                fileName={storedFile.fileName}
                fileType={storedFile.fileType}
                previewUrl={storedFile.previewUrl}
                fileSizeBytes={storedFile.fileSizeBytes}
              />
            </div>
          ) : (
            <div className="bg-white dark:bg-[#20252a] border border-[#dce8e0] dark:border-[#313840] rounded-lg p-12 text-center min-h-[420px] flex flex-col items-center justify-center">
              <FileUp className="w-10 h-10 text-[#8ecba8] dark:text-[#72b58e] mb-3" />
              <p className="text-sm font-semibold text-[#14211a] dark:text-[#e4e8ec] mb-1">
                No Medical Report Selected
              </p>
              <p className="text-xs text-[#5c6b63] dark:text-[#8b949e] max-w-sm leading-relaxed">
                Select a PDF, PNG, or JPG/JPEG laboratory report on the left to preview
                the document here before submitting it to the assigned doctor.
              </p>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
