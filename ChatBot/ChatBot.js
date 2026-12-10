import React, { useState, useRef, useEffect, useCallback } from "react";
import { FiSend, FiX, FiMinus, FiRefreshCw, FiPaperclip, FiFileText, FiUploadCloud, FiMic, FiMicOff, FiMaximize2, FiMinimize2 } from "react-icons/fi";
import { BsRobot, BsPerson, BsChatDotsFill } from "react-icons/bs";
import "./ChatBot.css";

// ─── Service Imports ──────────────────────────────────────────────────────────
import {
  searchPatients,
  checkPatientOpdAndIpdStatus,
  fetchSpecializations,
  fetchDoctors,
  fetchDoctorCharges,
  fetchDiarySlots,
  checkSlotAvailability,
  registerQuickPatient,
  bookOpdAppointment,
  fetchLocationByPincode,
  getActiveUserId,
} from "./opdBookingService";

import {
  fetchInvestigationCategories,
  fetchInvestigationTests,
  fetchInvestigationParameters,
  submitRequestInvestigation,
  getFormattedDateTime,
  DEFAULT_INVESTIGATION_CATEGORIES,
} from "./investigationService";

import {
  checkPatientAdmitStatus,
  fetchWards,
  fetchAvailableBeds,
  buildIpdAdmissionPayload,
  admitPatientToIpd,
} from "./ipdAdmissionService";

import {
  sendPasswordResetOtp,
  verifyPasswordResetOtp,
  updateAccountPassword,
  validatePasswordFormat,
} from "./passwordService";

import {
  fetchVitalsMaster,
  savePatientVitals,
  getTodayDate,
  getCurrentTime,
  DEFAULT_VITALS_MASTER,
} from "./vitalsService";

import {
  PAYMENT_MODES,
  checkPaymodeChangeAccess,
  fetchPatientTransactions,
  updateTransactionPaymentMode,
} from "./paymentModeService";

import {
  fetchChargeTypes,
  searchChargeNames,
  createPatientCharge,
  checkAddChargeAccess,
  getAddChargeAccessData,
} from "./addChargeService";

import {
  checkOtBookingAccess,
  fetchOtRooms,
  fetchOtProcedures,
  fetchOtSurgeons,
  fetchOtAssistingSurgeons,
  fetchOtAnesthesiologists,
  fetchOtAvailableSlots,
  checkOtSlotAvailability,
  calculateEndTime as calculateOtEndTime,
  bookOtSchedule,
} from "./otBookingService";

import {
  checkPanchkarmaBookingAccess,
  fetchPanchkarmaRooms,
  fetchPanchkarmaProcedures,
  fetchPanchkarmaConsultants,
  fetchPanchkarmaTherapists,
  calculateEndTime as calculatePanchkarmaEndTime,
  bookPanchkarmaSchedule,
} from "./panchkarmaBookingService";

import {
  checkPrescriptionAccess,
  fetchPharmacyLocations,
  searchMedicines,
  calculatePrescriptionQuantity,
  savePrescription,
  normalizeFrequency,
  normalizeInstruction,
  fetchPrescriptionMaster,
  fetchMedicineDetails,
  DEFAULT_FREQUENCIES,
  DEFAULT_INSTRUCTIONS,
} from "./prescriptionService";

import {
  QUERY_TYPES,
  PRIORITY_MAP,
  fetchSupportModules,
  createSupportTicket,
} from "./supportTicketService";

// ─── Constants ────────────────────────────────────────────────────────────────
const BOT_NAME = "SmartCare AI";
const TYPING_DELAY_MS = 600;

export const QUICK_SUGGESTIONS = [
  "Clinic Profile",
  "Manage Users",
  "Support Ticket",
  "Access Management",
  "Subscription",
];

export const ALL_SERVICES = [
  { key: "REQUEST_PRESCRIPTION", title: "💊 Request Prescription", name: "Request Prescription", flow: "REQUEST_PRESCRIPTION", variant: "primary", active: true },
  { key: "BOOK_OT", title: "🏥 Book OT", name: "Book OT", flow: "BOOK_OT", active: true },
  { key: "BOOK_PANCHKARMA", title: "🌿 Book Panchkarma", name: "Book Panchkarma", flow: "BOOK_PANCHKARMA", active: true },
  { key: "PATIENT_REGISTRATION", title: "➕ Register New Patient", name: "Register New Patient", flow: "PATIENT_REGISTRATION", active: true },
  { key: "ADD_CHARGE", title: "💰 Add Patient Charge", name: "Add Patient Charge", flow: "ADD_CHARGE", active: true },
  { key: "RECORD_VITALS", title: "🩺 Record Vitals", name: "Record Vitals", flow: "RECORD_VITALS", active: false },
  { key: "CHANGE_PAYMENT_MODE", title: "💳 Change Advance Payment Mode", name: "Change Advance Payment Mode", flow: "CHANGE_PAYMENT_MODE", active: true },
  { key: "OPD_BOOKING", title: "📅 Book OPD Appointment", name: "Book OPD Appointment", flow: "OPD_BOOKING", active: true },
  { key: "IPD_ADMISSION", title: "🏨 IPD Admission", name: "IPD Admission", flow: "IPD_ADMISSION", active: true },
  { key: "REQUEST_INVESTIGATION", title: "🔬 Request Investigation", name: "Request Investigation", flow: "REQUEST_INVESTIGATION", active: true },
  { key: "SUPPORT_TICKET", title: "❓ Other (Support Ticket / Help)", name: "Other Support Ticket", flow: "SUPPORT_TICKET", active: true },
];

export const isServiceActive = (flow) =>
  ALL_SERVICES.some((s) => s.flow === flow && s.active === true);

export const WELCOME_SERVICES = ALL_SERVICES
  .filter((s) => s.active === true)
  .map((s, idx) => ({
    id: idx + 1,
    label: `${idx + 1}. ${s.title}`,
    name: s.name,
    action: "TRIGGER_FLOW",
    flow: s.flow,
    ...(s.variant ? { variant: s.variant } : {}),
  }));

// ─── Knowledge Base ──────────────────────────────────────────────────────────
const knowledgeBase = [
  {
    patterns: ["hello", "hi", "hey", "namaste", "hii", "greetings", "menu", "service", "services", "help", "options", "start"],
    response:
      `Hello! 👋 I'm here to assist you. Please choose an action below, or type the **number (1-${WELCOME_SERVICES.length})** or **service name**:`,
    options: WELCOME_SERVICES,
  },
  {
    patterns: ["clinic profile", "clinic setting", "hospital profile", "business name", "update logo"],
    response:
      "🏥 **Clinic Profile** allows you to manage:\n• Business Name & Registration\n• Owner (SPOC) & Email\n• Mobile, Landline & Address\n• Logo Upload\n• Start & End Time\n• Invoice Settings & System Toggles\n\nGo to **Settings → Clinic Profile** to make changes.",
  },
  {
    patterns: ["manage user", "user management", "add user", "delete user", "create user"],
    response:
      "👥 **Manage User** lets you:\n• Add new staff members\n• Assign job titles & departments\n• Set user credentials\n• Activate / Deactivate accounts\n\nNavigate to **Settings → Manage User** to get started.",
  },
  {
    patterns: ["access management", "permission", "role", "access control", "rights"],
    response:
      "🔐 **Access Management** controls:\n• Module-level permissions per user/role\n• Read, Write, Edit & Delete rights\n• Department-wise access restrictions\n\nNavigate to **Settings → Access Management** to configure.",
  },
  {
    patterns: ["ticket", "support ticket", "new ticket", "view ticket", "raise ticket", "issue"],
    response:
      "🎫 **Support Tickets** help you track issues:\n• **New Ticket** – Raise a fresh support request\n• **View Ticket** – Monitor status of existing tickets\n\nGo to **Settings → Support** to manage your tickets.",
  },
  {
    patterns: ["subscription", "plan", "billing", "payment", "renew"],
    response:
      "💳 **Subscription Master** shows your:\n• Current plan details\n• Renewal date & billing cycle\n• Feature inclusions\n\nContact support for plan upgrades or billing queries.",
  },
  {
    patterns: ["notification", "alert", "reminder", "sms", "email notification"],
    response:
      "🔔 **Notification Master** manages:\n• SMS & Email alerts\n• OPD/IPD appointment reminders\n• System-generated notifications\n\nNavigate to **Settings → Notification Master** to configure.",
  },
  {
    patterns: ["task", "task management", "todo", "assign task"],
    response:
      "✅ **Task Management** helps your team:\n• Create & assign tasks\n• Set priorities and deadlines\n• Track task completion status\n\nGo to **Settings → Task Management** to manage your workflow.",
  },
  {
    patterns: ["location", "branch", "location master", "hospital branch"],
    response:
      "📍 **Location/Branch Master** allows you to:\n• Add multiple clinic branches\n• Configure branch-specific settings\n• Assign staff to locations\n\nNavigate to **Settings → Location Master** to manage branches.",
  },
  {
    patterns: ["opd", "outpatient", "appointment", "book appointment", "opd schedule"],
    response:
      "📋 **OPD Module** handles:\n• Patient appointment booking\n• Doctor scheduling & diary slots\n• Consultation charges & invoicing\n• Instant patient registration",
    options: [
      { label: "📅 Book OPD Appointment Now", action: "TRIGGER_FLOW", flow: "OPD_BOOKING", variant: "primary" },
      { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
    ],
  },
  {
    patterns: ["ipd", "inpatient", "admission", "discharge", "ward", "admit"],
    response:
      "🏨 **IPD Module** manages:\n• Patient admissions & real-time bed allocation\n• Ward management\n• Discharge summaries\n• IPD billing & invoicing",
    options: [
      { label: "🏨 Admit Patient to IPD", action: "TRIGGER_FLOW", flow: "IPD_ADMISSION", variant: "primary" },
      { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
    ],
  },
  {
    patterns: ["investigation", "lab", "pathology", "radiology", "blood test", "test request", "xray"],
    response:
      "🔬 **Investigation Module** handles:\n• Laboratory & Pathology test requests\n• Radiology (X-Ray, Ultrasound, CT, MRI)\n• Cardiology (ECG, ECHO)\n• Doctor's clinical advice & priority flags (Routine/Urgent)",
    options: [
      { label: "🔬 Request Investigation Now", action: "TRIGGER_FLOW", flow: "REQUEST_INVESTIGATION", variant: "primary" },
    ],
  },
  {
    patterns: ["register patient", "add patient", "new patient", "patient registration", "create patient"],
    response:
      "👤 **Patient Registration** allows you to register a new patient directly into SmartCare with official UHID generation, automatic postal pincode detection, and verification.",
    options: [
      { label: "➕ Start Patient Registration", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION", variant: "primary" },
    ],
  },
  // {
  //   patterns: [
  //     "vital",
  //     "vitals",
  //     "record vitals",
  //     "patient vitals",
  //     "save vitals",
  //     "temperature",
  //     "blood pressure",
  //     "pulse",
  //     "spo2",
  //     "sugar",
  //     "bp check",
  //   ],
  //   response:
  //     "🩺 **Patient Vitals Module**:\n• Record vital signs (Temperature °F, HR/Pulse, RR, Sys/Dia BP, RBS, SpO2)\n• Direct synchronization with IPD / Inpatient Chart & OPD Records\n• Real-time validation against normal physiological ranges",
  //   options: [
  //     { label: "🩺 Record Vitals Now", action: "TRIGGER_FLOW", flow: "RECORD_VITALS", variant: "primary" },
  //   ],
  // },
  {
    patterns: [
      "password",
      "forgot password",
      "reset password",
      "change password",
      "recover password",
      "password bhul",
      "recover account",
    ],
    response:
      "🔐 **Forgot Password / Account Recovery**:\n\nYou can recover your account securely via Mobile OTP right here in the chat, or from the login page.",
    options: [
      { label: "🔑 Reset Password via OTP", action: "TRIGGER_FLOW", flow: "FORGOT_PASSWORD", variant: "primary" },
    ],
  },
  {
    patterns: [
      "payment mode",
      "Change Advance  Payment Mode",
      "update payment mode",
      "paymode",
      "change paymode",
      "credit account",
      "view credit account",
      "advance paymode",
    ],
    response:
      "💳 **Payment Mode Management**:\n• Change Advance  Payment Mode (Cash, UPI, Card, NEFT, Cheque) for patient advance/credit receipts\n• Access is controlled via **ACCESSAUTHDATA** (`sclyte_disable_change_paymode` permission)\n• Directly synchronized with View Credit Account & billing ledgers",
    options: [
      { label: "💳 Change Advance  Payment Mode", action: "TRIGGER_FLOW", flow: "CHANGE_PAYMENT_MODE", variant: "primary" },
    ],
  },
  {
    patterns: [
      "add charge",
      "add charges",
      "charge patient",
      "patient charge",
      "create charge",
      "billing charge",
      "new charge",
      "hospital charge",
      "charges",
    ],
    response:
      "💰 **Add Patient Charge (Billing)**:\n• Add consultation, nursing care, bed & room, procedure, or investigation charges\n• Choose doctor and select charge item from detailed SmartCare billing master\n• Automatically posts to patient account ledger and View Account",
    options: [
      { label: "💰 Add Charge Now", action: "TRIGGER_FLOW", flow: "ADD_CHARGE", variant: "primary" },
    ],
  },
  {
    patterns: [
      "book ot",
      "ot booking",
      "operation theatre",
      "book operation theatre",
      "ot schedule",
      "surgery booking",
      "schedule surgery",
      "ot",
    ],
    response:
      "🏥 **Book OT (Operation Theatre)**:\n• Schedule surgical procedures, operation theatre slots, and surgeries\n• Select OT Room, Procedure, Lead Surgeon & Anesthesiologist\n• Set Date, Start Time & Duration with automatic conflict checking\n• Directly synced with SmartCare IPD Operation Theatre Schedule",
    options: [
      { label: "🏥 Book OT Now", action: "TRIGGER_FLOW", flow: "BOOK_OT", variant: "primary" },
    ],
  },
  {
    patterns: [
      "book panchkarma",
      "panchkarma booking",
      "panchakarma",
      "book panchakarma",
      "panchkarma therapy",
      "ayurvedic therapy",
      "ayush booking",
      "ayush setup",
    ],
    response:
      "🌿 **Book Panchkarma (Ayurveda / Ayush)**:\n• Schedule therapeutic Panchkarma treatments (Abhyanga, Shirodhara, Basti, etc.)\n• Select Panchkarma Therapy Room, Procedure, Consultant & Therapist\n• Set Date, Time Slot & Duration\n• Fully integrated with SmartCare Ayush module",
    options: [
      { label: "🌿 Book Panchkarma Now", action: "TRIGGER_FLOW", flow: "BOOK_PANCHKARMA", variant: "primary" },
    ],
  },
  {
    patterns: [
      "request prescription",
      "prescription",
      "prescribe medicine",
      "prescribe",
      "new prescription",
      "rx",
      "medicine order",
      "pharmacy request",
    ],
    response:
      "💊 **Request Prescription (Doctor / Clinical)**:\n• Prescribe medicines with dosage, frequency (1-0-1, SOS, etc.), duration & instructions\n• Real-time duplicate medicine checks and automatic quantity calculation\n• Routes directly to hospital pharmacy for dispensing with full clinical safety",
    options: [
      { label: "💊 Request Prescription Now", action: "TRIGGER_FLOW", flow: "REQUEST_PRESCRIPTION", variant: "primary" },
    ],
  },
  {
    patterns: ["help", "what can you do", "features", "capabilities"],
    response:
      "🤖 I'm **SmartCare AI** — here to assist you with:\n\n• 💊 **Request Prescription** (Clinical Safe E-Prescriptions)\n• 🏥 **Book OT** (Operation Theatre Scheduling)\n• 🌿 **Book Panchkarma** (Ayurvedic Therapy Scheduling)\n• 👤 **Patient Registration** (Conversational Add Patient)\n• 💰 **Add Patient Charge** (Billing / Add Charges)\n• 💳 **Change Advance  Payment Mode** (Credit Account / Receipts)\n• 🔬 **Request Investigation** (Pathlab, Radiology, Cardiology)\n• 📅 **Book OPD Appointments**\n• 🏨 **IPD Patient Admission**\n• ⚙️ Settings, Users, Access & Subscriptions\n\nJust type what you'd like to do or choose an option below!",
    options: [
      { label: "💊 Request Prescription", action: "TRIGGER_FLOW", flow: "REQUEST_PRESCRIPTION", variant: "primary" },
      { label: "🏥 Book OT", action: "TRIGGER_FLOW", flow: "BOOK_OT" },
      { label: "🌿 Book Panchkarma", action: "TRIGGER_FLOW", flow: "BOOK_PANCHKARMA" },
      { label: "➕ Register Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
      { label: "💰 Add Charge", action: "TRIGGER_FLOW", flow: "ADD_CHARGE" },
      // { label: "🩺 Record Vitals", action: "TRIGGER_FLOW", flow: "RECORD_VITALS" },
      { label: "💳 Change Advance  Payment Mode", action: "TRIGGER_FLOW", flow: "CHANGE_PAYMENT_MODE" },
      { label: "🔬 Request Investigation", action: "TRIGGER_FLOW", flow: "REQUEST_INVESTIGATION" },
      { label: "📅 Book OPD", action: "TRIGGER_FLOW", flow: "OPD_BOOKING" },
      { label: "🏨 IPD Admission", action: "TRIGGER_FLOW", flow: "IPD_ADMISSION" },
    ],
  },
  {
    patterns: ["thank", "thanks", "thank you", "shukriya", "dhanyawad"],
    response:
      "You're very welcome! 😊 Is there anything else I can assist you with today? Feel free to ask anytime!",
  },
  {
    patterns: ["bye", "goodbye", "exit", "close chat"],
    response:
      "Goodbye! 👋 Have a wonderful and productive day! If you need assistance again, I'm always here.",
  },
  {
    patterns: ["invoice", "billing", "bill", "invoice summary"],
    response:
      "🧾 **Invoice & Billing** settings include:\n• Invoice Summary Name\n• Invoice Sequence Number\n• Setup Standard Charge (On Admission Date)\n• OPD Payment Mode configuration\n\nConfigure these under **Clinic Profile → Invoice Settings**.",
  },
];

function getBotResponse(userInput) {
  const lower = userInput.toLowerCase().trim();
  for (const entry of knowledgeBase) {
    if (entry.patterns.some((p) => lower.includes(p))) {
      return { text: entry.response, options: entry.options || [] };
    }
  }
  return {
    text: "🤔 I'm not sure about that specific query. Here's what I can help you with:\n\n• **Patient Registration & OPD/IPD Flows**\n• **Request Investigation (Lab & Radiology)**\n• **Clinic & User Settings**\n• **Access & Permissions**\n• **Tickets & Subscriptions**\n\nPlease try rephrasing, or select a quick option below.",
    options: [
      { label: "➕ Register Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
      { label: "🔬 Request Investigation", action: "TRIGGER_FLOW", flow: "REQUEST_INVESTIGATION" },
      { label: "📅 Book OPD Appointment", action: "TRIGGER_FLOW", flow: "OPD_BOOKING" },
    ],
  };
}

function formatMessage(text) {
  if (!text) return "";
  let formatted = text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
  formatted = formatted.replace(/\n/g, "<br/>");
  return formatted;
}

const formatTime = (date) =>
  date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

export const getPatientDisplayName = (p) => {
  if (!p) return "Patient";
  const name =
    p.patientname ||
    p.patientName ||
    p.patient_name ||
    p.name ||
    p.fullname ||
    `${p.firstname || ""} ${p.lastname || ""}`.trim();
  return name && name.trim() ? name.trim() : "Patient";
};

// ─── Initial Session State ────────────────────────────────────────────────────
const initialSession = {
  active: false,
  flowType: null, // "PATIENT_REGISTRATION" | "REQUEST_INVESTIGATION" | "OPD_BOOKING" | "IPD_ADMISSION" | "FORGOT_PASSWORD"
  step: null,
  data: {},
};

export const WELCOME_MESSAGE_TEXT =
  `Hello! 👋 Welcome back to **${BOT_NAME}**.\n\n` +
  `I'm your intelligent healthcare assistant. How can I assist you today? Please choose an action below, or type the **number (1-${WELCOME_SERVICES.length})** or **service name**:`;

// ─── Main ChatBot Component ───────────────────────────────────────────────────
const ChatBot = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 1,
      sender: "bot",
      text: WELCOME_MESSAGE_TEXT,
      options: WELCOME_SERVICES,
      noScroll: true,
      timestamp: new Date(),
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [optionSearchMap, setOptionSearchMap] = useState({});
  const [isTyping, setIsTyping] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [session, setSession] = useState(initialSession);
  const [hasBottomBtn, setHasBottomBtn] = useState(() => {
    return window.location.pathname.toLowerCase().includes("maindashboard");
  });

  useEffect(() => {
    const checkBottomBtn = () => {
      const isDashboard = window.location.pathname.toLowerCase().includes("maindashboard");
      const supportBtn =
        document.getElementById("sc-support-btn") ||
        document.querySelector('[data-bs-target="#viewSupport1"]');

      if (supportBtn) {
        const style = window.getComputedStyle(supportBtn);
        const rect = supportBtn.getBoundingClientRect();
        const isVisible =
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.opacity !== "0" &&
          rect.width > 0 &&
          rect.height > 0;
        setHasBottomBtn(isVisible);
      } else {
        setHasBottomBtn(isDashboard);
      }
    };

    checkBottomBtn();
    const interval = setInterval(checkBottomBtn, 400);
    const observer = new MutationObserver(checkBottomBtn);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    window.addEventListener("resize", checkBottomBtn);

    return () => {
      clearInterval(interval);
      observer.disconnect();
      window.removeEventListener("resize", checkBottomBtn);
    };
  }, []);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const ticketFileInputRef = useRef(null);
  const dragCounterRef = useRef(0);

  // File attachment & drag/drop states
  const [attachedFile, setAttachedFile] = useState(null);
  const [attachedPreview, setAttachedPreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  // Voice recognition (Mic) states & refs
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);
  const isListeningRef = useRef(false);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) { }
      }
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping, scrollToBottom]);

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [isOpen]);

  // Helper: append bot message (automatically hides any inactive service buttons)
  const pushBotMessage = useCallback((text, options = [], widget = null, noScroll = false) => {
    const filteredOptions = Array.isArray(options)
      ? options.filter((opt) => {
        if (opt && opt.flow && opt.flow !== "FORGOT_PASSWORD") {
          return isServiceActive(opt.flow);
        }
        return true;
      })
      : [];

    setMessages((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        sender: "bot",
        text,
        options: filteredOptions,
        widget,
        noScroll,
        timestamp: new Date(),
      },
    ]);
  }, []);

  // Helper: append user message
  const pushUserMessage = useCallback((text, file = null, filePreview = null) => {
    setMessages((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        sender: "user",
        text,
        file,
        filePreview,
        timestamp: new Date(),
      },
    ]);
  }, []);

  // Centralized file processor for Direct Upload, Clipboard Paste, and Drag & Drop
  const processFile = useCallback(
    (file) => {
      if (!file) return;

      const MAX_SIZE = 1 * 1024 * 1024; // 1 MB per SupportPage.js server limit
      if (file.size > MAX_SIZE) {
        pushBotMessage(
          `⚠️ **File Too Large**: "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(2)} MB.\n\n` +
          `The maximum permitted upload size is **1 MB** (Spring multipart server limit).\n` +
          `Please select a smaller file (or compressed image), or select **Skip Document Upload**:`,
          session.active && session.flowType === "SUPPORT_TICKET" && session.step === "ATTACH_DOCUMENT"
            ? [
              { label: "📎 Choose Smaller File", value: "TRIGGER_FILE_UPLOAD", variant: "primary" },
              { label: "⏩ Skip Document Upload", value: "SKIP_DOCUMENT" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
            : []
        );
        return;
      }

      // If user is currently at Support Ticket ATTACH_DOCUMENT step, automatically wire it into ticket
      if (session.active && session.flowType === "SUPPORT_TICKET" && session.step === "ATTACH_DOCUMENT") {
        const finalizeTicketAttachment = (previewUrl) => {
          pushUserMessage(
            `📎 Attached: ${file.name} (${Math.round(file.size / 1024)} KB)`,
            file,
            previewUrl
          );

          const updatedData = {
            ...session.data,
            file,
            fileName: file.name,
            fileSize: `${Math.round(file.size / 1024)} KB`,
          };

          setSession({
            active: true,
            flowType: "SUPPORT_TICKET",
            step: "CONFIRM_TICKET",
            data: updatedData,
          });

          pushBotMessage(
            `📎 **Document Attached**: **${file.name}** (${Math.round(file.size / 1024)} KB) ✅\n\n` +
            `📋 **Support Ticket Confirmation Summary**\n\n` +
            `• 🎫 **Query Type**: ${updatedData.queryType}\n` +
            `• 🏷️ **Module**: ${updatedData.module || "General"}\n` +
            `• ⚡ **Priority**: **${updatedData.priority || "MEDIUM"}**\n` +
            `• 📱 **Contact Mobile**: ${updatedData.alternateMobile ? `+91 ${updatedData.alternateMobile}` : "*None specified*"}\n` +
            `• 📝 **Description**: "${updatedData.comment}"\n` +
            `• 📎 **Attached Document**: ${file.name}\n` +
            `• 👤 **Created By**: ${localStorage.getItem("UserId") || "Current User"}\n\n` +
            `Please review your ticket details above and click **Confirm & Submit Ticket** to raise it.`,
            [
              {
                label: "✅ Confirm & Submit Ticket",
                value: "CONFIRM_SUBMIT_TICKET",
                variant: "primary",
              },
              {
                label: "✏️ Edit Description",
                value: "EDIT_COMMENT",
              },
              {
                label: "❌ Cancel",
                value: "CANCEL",
                variant: "cancel",
              },
            ]
          );
        };

        if (file.type && file.type.startsWith("image/")) {
          const reader = new FileReader();
          reader.onload = (e) => finalizeTicketAttachment(e.target.result);
          reader.onerror = () => finalizeTicketAttachment(null);
          reader.readAsDataURL(file);
        } else {
          finalizeTicketAttachment(null);
        }
        return;
      }

      // Default: Staged attachment in chat input (like ChatGPT / Gemini)
      setAttachedFile(file);
      if (file.type && file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = (e) => {
          setAttachedPreview(e.target.result);
        };
        reader.readAsDataURL(file);
      } else {
        setAttachedPreview(null);
      }
    },
    [session, pushBotMessage, pushUserMessage]
  );

  // Handler: support ticket file attachment
  const handleTicketFileSelect = useCallback(
    (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      processFile(file);
    },
    [processFile]
  );

  // Handler: Clipboard Paste (Ctrl+V) for screenshots and files
  const handlePaste = useCallback(
    (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === "file") {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            processFile(file);
            break;
          }
        }
      }
    },
    [processFile]
  );

  // Handlers: Drag & Drop over chatbot window
  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDragEnter = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragging(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounterRef.current = 0;
      setIsDragging(false);

      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        processFile(files[0]);
      }
    },
    [processFile]
  );

  // Helper: cancel flow
  const cancelFlow = useCallback(
    (reason = "Action cancelled.") => {
      setSession(initialSession);
      pushBotMessage(
        `${reason}\n\nHow else may I assist you today? Please choose an action below, or type the **number (1-${WELCOME_SERVICES.length})** or **service name**:`,
        WELCOME_SERVICES,
        null,
        true
      );
    },
    [pushBotMessage]
  );

  // Helper: Show Main Menu with all active services
  const showMainMenu = useCallback(
    (greeting = null) => {
      setSession(initialSession);
      const text =
        greeting ||
        `🏠 **Main Menu — SmartCare Services**\n\nHow can I assist you today? Please choose an action below, or type the **number (1-${WELCOME_SERVICES.length})** or **service name**:`;
      pushBotMessage(text, WELCOME_SERVICES, null, true);
    },
    [pushBotMessage]
  );

  // ─── Flow Initiators ────────────────────────────────────────────────────────
  const startPatientRegistration = useCallback(() => {
    setSession({
      active: true,
      flowType: "PATIENT_REGISTRATION",
      step: "TITLE",
      data: {
        country: "India",
        whopay: "Patient (Self Pay)",
      },
    });
    pushBotMessage(
      "📋 **Patient Registration (Step 1 of 8)**\n\nPlease select the patient's **Title / Initial**:",
      [
        { label: "Mr.", value: "Mr." },
        { label: "Mrs.", value: "Mrs." },
        { label: "Miss.", value: "Miss." },
        { label: "Ms.", value: "Ms." },
        { label: "Master", value: "Master" },
        { label: "Baby", value: "Baby" },
        { label: "Dr.", value: "Dr." },
        { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
      ]
    );
  }, [pushBotMessage]);

  const startRequestInvestigation = useCallback(() => {
    setSession({
      active: true,
      flowType: "REQUEST_INVESTIGATION",
      step: "PATIENT_SEARCH",
      data: {
        location: "All",
        dateTime: getFormattedDateTime(),
        priority: "Routine",
        isUrgent: false,
        adviceLanguage: "English",
        advice: "",
      },
    });
    pushBotMessage(
      "🔬 **Request Investigation (Step 1 of 7)**\n\nPlease enter the **Patient Name, UHID** to search for the patient:",
      [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
    );
  }, [pushBotMessage]);

  const startOpdBooking = useCallback(() => {
    setSession({
      active: true,
      flowType: "OPD_BOOKING",
      step: "PATIENT_SEARCH",
      data: {},
    });
    pushBotMessage(
      "📅 **Book OPD Appointment (Step 1 of 5)**\n\nPlease enter the **Patient Name, UHID** to search, or register a new patient:",
      [
        { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
        { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
      ]
    );
  }, [pushBotMessage]);

  const startIpdAdmission = useCallback(() => {
    setSession({
      active: true,
      flowType: "IPD_ADMISSION",
      step: "PATIENT_SEARCH",
      data: {},
    });
    pushBotMessage(
      "🏨 **IPD Patient Admission (Step 1 of 4)**\n\nPlease enter the **Patient Name, UHID** to locate the patient for admission:",
      [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
    );
  }, [pushBotMessage]);

  const startForgotPassword = useCallback(() => {
    setSession({
      active: true,
      flowType: "FORGOT_PASSWORD",
      step: "USER_ID",
      data: {},
    });

    const activeUser = getActiveUserId();
    const options = [];
    if (activeUser && activeUser !== "Demo01234") {
      options.push({ label: `👤 Use My User ID (${activeUser})`, value: activeUser });
    }
    options.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

    pushBotMessage(
      "🔐 **Forgot Password — Account Verification (Step 1 of 2)**\n\n" +
      "Recover your account securely via Mobile OTP.\n\n" +
      "Please enter your **User ID / Username** (e.g. *DrSharma* or *admin*):",
      options
    );
  }, [pushBotMessage]);

  const startVitalsFlow = useCallback(() => {
    setSession({
      active: true,
      flowType: "RECORD_VITALS",
      step: "PATIENT_SEARCH",
      data: {
        findings: {},
      },
    });

    pushBotMessage(
      "🩺 **Record Patient Vitals (Step 1 of 8)**\n\n" +
      "Record patient vital signs (Temperature, Pulse, Blood Pressure, Respiratory Rate, SpO2, RBS).\n\n" +
      "Please enter the **Patient Name, UHID** to locate the patient:",
      [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
    );
  }, [pushBotMessage]);

  const startPaymentModeFlow = useCallback(() => {
    try {
      // 1. Permission check based on ACCESSAUTHDATA (sclyte_disable_change_paymode)
      const hasAccess = typeof checkPaymodeChangeAccess === "function" ? checkPaymodeChangeAccess() : false;
      if (!hasAccess) {
        pushBotMessage(
          "🔒 **Access Restricted — Change Advance  Payment Mode**\n\n" +
          "Your current user account does not have permission (**sclyte_disable_change_paymode**) to change transaction payment modes in SmartCare.\n\n" +
          "Please contact your hospital administrator to grant payment mode modification rights under **Settings → Access Management**.",
          [
            { label: "💳 View Credit Account Info", value: "VIEW_CREDIT_INFO" },
            { label: "🏠 Main Menu", value: "MAIN_MENU" },
          ]
        );
        return;
      }

      setSession({
        active: true,
        flowType: "CHANGE_PAYMENT_MODE",
        step: "PATIENT_SEARCH",
        data: {},
      });

      pushBotMessage(
        "💳 **Change Advance  Payment Mode — Credit Account (Step 1 of 3)**\n\n" +
        "Update the payment mode (Cash, UPI, Card, NEFT, Cheque) for patient receipts & advance transactions.\n\n" +
        "Please enter the **Patient Name, UHID** to view their credit transactions:",
        [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
      );
    } catch (err) {
      console.error("startPaymentModeFlow error:", err);
      pushBotMessage(
        "⚠️ **Error Checking Access**\n\nCould not verify payment mode permissions. Please try again.",
        [{ label: "🏠 Main Menu", value: "MAIN_MENU" }]
      );
    }
  }, [pushBotMessage]);

  const startAddChargeFlow = useCallback(() => {
    try {
      // 1. Permission check based on ACCESSAUTHDATA (client_addcharge)
      const hasAccess = typeof checkAddChargeAccess === "function" ? checkAddChargeAccess() : true;
      if (!hasAccess) {
        pushBotMessage(
          "🔒 **Access Restricted — Add Patient Charge**\n\n" +
          "Your current user account does not have permission (**client_addcharge**) to create or post patient charges in SmartCare.\n\n" +
          "Please contact your hospital administrator to grant billing and charge creation rights under **Settings → Access Management**.",
          [
            { label: "💳 View Credit Account", value: "VIEW_CREDIT_INFO" },
            { label: "🏠 Main Menu", value: "MAIN_MENU" },
          ]
        );
        return;
      }

      setSession({
        active: true,
        flowType: "ADD_CHARGE",
        step: "PATIENT_SEARCH",
        data: {
          qty: 1,
          accessRules: typeof getAddChargeAccessData === "function" ? getAddChargeAccessData() : {},
        },
      });

      pushBotMessage(
        "💰 **Add Patient Charge — Billing (Step 1 of 5)**\n\n" +
        "Add hospital charges, consultation, nursing, bed charges, or procedures directly to a patient's account.\n\n" +
        "Please enter the **Patient Name, UHID** to search:",
        [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
      );
    } catch (err) {
      console.error("startAddChargeFlow error:", err);
      pushBotMessage(
        "⚠️ **Error Checking Access**\n\nCould not verify charge creation permissions. Please try again.",
        [{ label: "🏠 Main Menu", value: "MAIN_MENU" }]
      );
    }
  }, [pushBotMessage]);

  const startBookOtFlow = useCallback(() => {
    try {
      const hasAccess = typeof checkOtBookingAccess === "function" ? checkOtBookingAccess() : true;
      if (!hasAccess) {
        pushBotMessage(
          "🔒 **Access Restricted — Book OT (Operation Theatre)**\n\n" +
          "Your user account is restricted from booking Operation Theatre slots (`sclyte_hide_otoption`).\n\n" +
          "Please contact your hospital administrator under **Settings → Access Management** to enable OT booking permissions.",
          [
            { label: "🏨 IPD Admission", action: "TRIGGER_FLOW", flow: "IPD_ADMISSION" },
            { label: "🏠 Main Menu", value: "MAIN_MENU" },
          ]
        );
        return;
      }

      setSession({
        active: true,
        flowType: "BOOK_OT",
        step: "PATIENT_SEARCH",
        data: {
          otCategory: "planned",
          otDuration: 60,
          durationMinute: 60,
          otDate: getTodayDate(),
          startTime: "10:00",
          endTime: "11:00",
          otTokenNo: "",
          otNotes: "",
          assistingSurgeonList: [],
        },
      });

      pushBotMessage(
        "🏥 **Book OT (Operation Theatre) — Step 1 of 7**\n\n" +
        "Schedule surgical procedures and reserve Operation Theatre rooms for patients.\n\n" +
        "Please enter the **Patient Name, UHID** to search:",
        [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
      );
    } catch (err) {
      console.error("startBookOtFlow error:", err);
      pushBotMessage(
        "⚠️ **Error Checking Access**\n\nCould not verify OT booking permissions. Please try again.",
        [{ label: "🏠 Main Menu", value: "MAIN_MENU" }]
      );
    }
  }, [pushBotMessage]);

  const startBookPanchkarmaFlow = useCallback(() => {
    try {
      const hasAccess = typeof checkPanchkarmaBookingAccess === "function" ? checkPanchkarmaBookingAccess() : true;
      if (!hasAccess) {
        pushBotMessage(
          "🔒 **Access Restricted — Book Panchkarma Therapy**\n\n" +
          "Ayush setup / Panchkarma booking module is not enabled for your facility or role (`CONFIGURATION.ayush_setup`).\n\n" +
          "Please check hospital settings or contact your administrator to activate Ayush Panchkarma module.",
          [
            { label: "🏨 IPD Admission", action: "TRIGGER_FLOW", flow: "IPD_ADMISSION" },
            { label: "🏠 Main Menu", value: "MAIN_MENU" },
          ]
        );
        return;
      }

      setSession({
        active: true,
        flowType: "BOOK_PANCHKARMA",
        step: "PATIENT_SEARCH",
        data: {
          otCategory: "planned",
          otDuration: 45,
          durationMinute: 45,
          otDate: getTodayDate(),
          startTime: "10:00",
          endTime: "10:45",
          otTokenNo: "",
          otNotes: "",
          assistingSurgeonList: [],
        },
      });

      pushBotMessage(
        "🌿 **Book Panchkarma (Ayurveda / Ayush) — Step 1 of 7**\n\n" +
        "Schedule Panchkarma therapy sessions and reserve therapy rooms for patients.\n\n" +
        "Please enter the **Patient Name, UHID** to search:",
        [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
      );
    } catch (err) {
      console.error("startBookPanchkarmaFlow error:", err);
      pushBotMessage(
        "⚠️ **Error Checking Access**\n\nCould not verify Panchkarma booking permissions. Please try again.",
        [{ label: "🏠 Main Menu", value: "MAIN_MENU" }]
      );
    }
  }, [pushBotMessage]);

  const startRequestPrescriptionFlow = useCallback(() => {
    try {
      const hasAccess = typeof checkPrescriptionAccess === "function" ? checkPrescriptionAccess() : true;
      if (!hasAccess) {
        pushBotMessage(
          "🔒 **Access Restricted — Request Prescription**\n\n" +
          "Your user account is currently restricted from creating or requesting electronic prescriptions (`disable_prescription` / `client_prescription`).\n\n" +
          "Please contact your hospital administrator under **Settings → Access Management** to grant prescription privileges.",
          [
            { label: "🔬 Request Investigation", action: "TRIGGER_FLOW", flow: "REQUEST_INVESTIGATION" },
            { label: "🏠 Main Menu", value: "MAIN_MENU" },
          ]
        );
        return;
      }

      setSession({
        active: true,
        flowType: "REQUEST_PRESCRIPTION",
        step: "PATIENT_SEARCH",
        data: {
          medicines: [],
          pharmacyLocationId: 1,
          pharmacyLocationName: "Main Hospital Pharmacy",
          followUpDays: 0,
          remark: "",
        },
      });

      pushBotMessage(
        "💊 **Request Prescription — Doctor / Clinical (Step 1 of 6)**\n\n" +
        "Prescribe medications safely with automated dosage calculation, frequency timing, and pharmacy synchronization.\n\n" +
        "Please enter the **Patient Name, UHID** to search:",
        [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
      );
    } catch (err) {
      console.error("startRequestPrescriptionFlow error:", err);
      pushBotMessage(
        "⚠️ **Error Checking Access**\n\nCould not verify prescription permissions. Please try again.",
        [{ label: "🏠 Main Menu", value: "MAIN_MENU" }]
      );
    }
  }, [pushBotMessage]);

  // 11. Support Ticket Flow Initiator (Pure Conversational, Aligned 100% with SupportPage.js)
  const startSupportTicketFlow = useCallback(() => {
    const storedMobile = (
      localStorage.getItem("MobileNumber") ||
      localStorage.getItem("UserMobile") ||
      ""
    )
      .replace(/\D/g, "")
      .slice(-10);

    setSession({
      active: true,
      flowType: "SUPPORT_TICKET",
      step: "QUERY_TYPE",
      data: {
        queryType: "",
        module: "",
        alternateMobile: storedMobile,
        comment: "",
        file: null,
        fileName: "",
      },
    });

    const queryOptions = QUERY_TYPES.map((q, idx) => ({
      label: `${idx + 1}. ${q}`,
      value: `QUERY_${q}`,
      queryType: q,
      index: idx + 1,
    }));
    queryOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

    pushBotMessage(
      "🎫 **Create Support Ticket — Help & Support (Step 1 of 4)**\n\n" +
      "Need technical assistance, reporting a bug, or requesting a feature? We're here to help!\n\n" +
      "Please select your **Query Type** below *(scroll to view all 9 options ↕)*, click an option, or type the number / name:",
      queryOptions
    );
  }, [pushBotMessage]);

  // ─── Flow Step Handlers ─────────────────────────────────────────────────────

  // 1. Patient Registration Step Handler
  const handlePatientRegistrationStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Patient registration cancelled.");
        return;
      }

      // Step 1: Title
      if (currentStep === "TITLE") {
        let normTitle = cleanInput.trim();
        if (normTitle.toLowerCase() === "miss" || normTitle.toLowerCase() === "miss.") normTitle = "Miss.";
        else if (normTitle.toLowerCase() === "mr" || normTitle.toLowerCase() === "mr.") normTitle = "Mr.";
        else if (normTitle.toLowerCase() === "mrs" || normTitle.toLowerCase() === "mrs.") normTitle = "Mrs.";
        else if (normTitle.toLowerCase() === "ms" || normTitle.toLowerCase() === "ms.") normTitle = "Ms.";
        else if (normTitle.toLowerCase() === "dr" || normTitle.toLowerCase() === "dr.") normTitle = "Dr.";
        currentData.title = normTitle;

        // Auto infer gender from Title (exactly matching AddPatient.js lines 5070-5087)
        if (["Mr.", "Master", "Babyboyof"].includes(normTitle)) {
          currentData.gender = "Male";
        } else if (["Mrs.", "Miss.", "Ms.", "BabyGirlof"].includes(normTitle)) {
          currentData.gender = "Female";
        }

        setSession({ ...session, step: "NAME", data: currentData });
        pushBotMessage(
          `Title set to **${normTitle}**.\n\nPlease enter the patient's **First & Last Name** (e.g. *Rahul Sharma*):`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 2: Name
      if (currentStep === "NAME") {
        const parts = cleanInput.split(/\s+/).filter(Boolean);
        currentData.firstname = (parts[0] || "PATIENT").toUpperCase();
        currentData.lastname = (parts.slice(1).join(" ") || parts[0] || "PATIENT").toUpperCase();
        currentData.fullname = `${currentData.title} ${currentData.firstname} ${currentData.lastname}`.trim();

        setSession({ ...session, step: "MOBILE", data: currentData });
        pushBotMessage(
          `Patient Name: **${currentData.fullname}**.\n\nPlease enter the **10-digit Mobile Number**:`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 3: Mobile
      if (currentStep === "MOBILE") {
        const digits = cleanInput.replace(/\D/g, "");
        if (digits.length !== 10 || !/^[6-9]/.test(digits)) {
          pushBotMessage("⚠️ Mobile number must start with 6-9 and be 10 digits (e.g. *9863845464*):", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }
        currentData.mobile = digits;

        setSession({ ...session, step: "GENDER", data: currentData });
        const detectedGender = currentData.gender || "Male";
        pushBotMessage(
          `Mobile: **+91-${currentData.mobile}**.\n\nPlease confirm patient's **Gender** (Auto-detected: **${detectedGender}**):`,
          [
            { label: `✅ ${detectedGender} (Confirm)`, value: detectedGender },
            { label: detectedGender === "Male" ? "Female" : "Male", value: detectedGender === "Male" ? "Female" : "Male" },
            { label: "Other", value: "Other" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 4: Gender
      if (currentStep === "GENDER") {
        currentData.gender = cleanInput;
        setSession({ ...session, step: "AGE_DOB", data: currentData });
        pushBotMessage(
          `Gender: **${cleanInput}**.\n\nPlease enter the patient's **Age** in years (e.g. *25*) or Date of Birth (DD-MM-YYYY):`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 5: Age or DOB
      if (currentStep === "AGE_DOB") {
        let age = null;
        let dob = "";

        // Check if user entered a date with delimiter (-, /, .)
        if (/[-/.]/.test(cleanInput)) {
          const parts = cleanInput.trim().split(/[-/.]/);
          if (parts.length === 3) {
            let y, m, d;
            if (parts[0].length === 4) {
              // Format: YYYY-MM-DD
              y = parseInt(parts[0], 10);
              m = parseInt(parts[1], 10);
              d = parseInt(parts[2], 10);
            } else if (parts[2].length === 4) {
              // Format: DD-MM-YYYY
              d = parseInt(parts[0], 10);
              m = parseInt(parts[1], 10);
              y = parseInt(parts[2], 10);
            }
            if (y && m && d && y > 1900 && y <= new Date().getFullYear() && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
              const mm = String(m).padStart(2, "0");
              const dd = String(d).padStart(2, "0");
              dob = `${y}-${mm}-${dd}`;
              age = new Date().getFullYear() - y;
            }
          }
        }

        // If not parsed as date, check if integer age (e.g. 25)
        if (!dob) {
          const parsedAge = parseInt(cleanInput.replace(/\D/g, ""), 10);
          if (!isNaN(parsedAge) && parsedAge > 0 && parsedAge < 130) {
            age = parsedAge;
            const birthYear = new Date().getFullYear() - age;
            dob = `${birthYear}-01-01`;
          } else {
            age = 25;
            dob = `${new Date().getFullYear() - 25}-01-01`;
          }
        }

        currentData.age = age;
        currentData.dob = dob;

        setSession({ ...session, step: "ADDRESS", data: currentData });
        pushBotMessage(
          `Age: **${age} Years** (DOB: ${dob}).\n\nPlease enter the patient's **Street Address / Area**:`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 6: Street Address
      if (currentStep === "ADDRESS") {
        currentData.address = cleanInput;
        setSession({ ...session, step: "PINCODE", data: currentData });
        pushBotMessage(
          `Address: **${cleanInput}**.\n\nPlease enter the **6-digit Pincode** (SmartCare will automatically detect City & State):`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 7: Pincode & Location Selection
      if (currentStep === "PINCODE") {
        const cleanPin = cleanInput.replace(/\D/g, "");
        if (cleanPin.length === 6) {
          setIsTyping(true);
          const locationInfo = await fetchLocationByPincode(cleanPin);
          setIsTyping(false);

          if (locationInfo && locationInfo.postOffices && locationInfo.postOffices.length > 0) {
            currentData.pincode = cleanPin;
            currentData.state = locationInfo.state || "Maharashtra";
            currentData.country = locationInfo.country || "India";

            // Options from postal api
            const poOptions = locationInfo.postOffices.slice(0, 6).map((po) => ({
              label: `${po.name}, ${po.district}`,
              value: `PO_${po.name}_${po.district}`,
              poData: po,
            }));
            poOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

            setSession({ ...session, step: "SELECT_POST_OFFICE", data: currentData });
            pushBotMessage(
              `📍 Found **${locationInfo.postOffices.length} locations** for Pincode **${cleanPin}** (${locationInfo.district}, ${locationInfo.state}).\n\nPlease select the specific **Post Office / Locality**:`,
              poOptions
            );
            return;
          }
        }

        // Fallback if not 6 digit or lookup failed
        currentData.pincode = cleanPin || "440025";
        currentData.city = cleanInput || "Nagpur";
        currentData.state = "Maharashtra";
        currentData.country = "India";

        setSession({ ...session, step: "PAYEE", data: currentData });
        pushBotMessage(
          `Location set to **${currentData.city}, ${currentData.state} (${currentData.pincode})**.\n\nPlease select **Pay By** category:`,
          [
            { label: "Patient (Self Pay)", value: "Client" },
            { label: "Third Party / Insurance", value: "Third Party" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 7b: Post Office Selection from Pincode API
      if (currentStep === "SELECT_POST_OFFICE") {
        if (selectedOption?.poData) {
          const po = selectedOption.poData;
          currentData.city = po.district || po.name || "Nagpur";
          if (po.name && po.district && po.name.toLowerCase() !== po.district.toLowerCase()) {
            if (!currentData.address.toLowerCase().includes(po.name.toLowerCase())) {
              currentData.address = `${currentData.address}, ${po.name}`;
            }
          }
          currentData.state = po.state || currentData.state || "Maharashtra";
          currentData.postcode = po.pincode || currentData.pincode;
        } else {
          const rawCity = cleanInput.replace(/^PO_/i, "").replace(/_/g, " ");
          const cityParts = rawCity.split(",").map((s) => s.trim());
          currentData.city = cityParts[cityParts.length - 1] || rawCity;
          if (cityParts.length > 1) {
            const loc = cityParts.slice(0, -1).join(", ");
            if (!currentData.address.toLowerCase().includes(loc.toLowerCase())) {
              currentData.address = `${currentData.address}, ${loc}`;
            }
          }
        }

        setSession({ ...session, step: "PAYEE", data: currentData });
        pushBotMessage(
          `Selected Locality: **${currentData.city}**, ${currentData.state}.\n\nPlease select **Pay By** category:`,
          [
            { label: "Patient (Self Pay)", value: "Client" },
            { label: "Third Party / Insurance", value: "Third Party" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 8: Payee & Summary Confirmation
      if (currentStep === "PAYEE") {
        currentData.whopay = cleanInput === "Third Party" ? "Third Party" : "Client";

        setSession({ ...session, step: "CONFIRMATION", data: currentData });
        pushBotMessage(
          `📋 **New Patient Registration Summary**:\n\n` +
          `• **Full Name**: ${currentData.fullname}\n` +
          `• **Gender & Age**: ${currentData.gender} • ${currentData.age} Years\n` +
          `• **Mobile Number**: +91-${currentData.mobile}\n` +
          `• **Street Address**: ${currentData.address}\n` +
          `• **City, State & Pincode**: ${currentData.city}, ${currentData.state} (${currentData.pincode || currentData.postcode}), ${currentData.country}\n` +
          `• **Pay By**: ${currentData.whopay === "Client" ? "Patient (Self Pay)" : currentData.whopay}\n\n` +
          `Please review the details. Would you like to register this patient in SmartCare?`,
          [
            { label: "✅ Confirm & Save Patient", value: "CONFIRM_SAVE", variant: "primary" },
            { label: "🔄 Start Over", value: "START_OVER", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Final Step: Submit Registration
      if (currentStep === "CONFIRMATION") {
        if (cleanInput === "START_OVER" || cleanInput.includes("Start Over")) {
          startPatientRegistration();
          return;
        }
        if (cleanInput === "CONFIRM_SAVE" || cleanInput.includes("Confirm")) {
          setIsTyping(true);
          const result = await registerQuickPatient({
            title: currentData.title,
            firstname: currentData.firstname,
            lastname: currentData.lastname,
            name: `${currentData.firstname} ${currentData.lastname}`,
            mobile: currentData.mobile,
            gender: currentData.gender,
            age: currentData.age,
            dob: currentData.dob,
            address: currentData.address,
            city: currentData.city,
            state: currentData.state,
            country: currentData.country,
            pincode: currentData.pincode,
            postcode: currentData.pincode,
            whopay: currentData.whopay,
          });
          setIsTyping(false);

          if (result && result.success) {
            setSession(initialSession);
            try {
              localStorage.setItem("NEWPATIENTVALIDATION", "1");
              document.getElementById("refreshNewPatient")?.click();
            } catch (_) { }
            const patientUhid = result.patient?.uhid || result.uhid || "Generated";
            pushBotMessage(
              `🎉 **Patient Registered Successfully!**\n\n` +
              `• **UHID**: \`${patientUhid}\`\n` +
              `• **Name**: **${currentData.fullname}**\n` +
              `• **Mobile**: +91-${currentData.mobile}\n` +
              `• **Location**: ${currentData.city}, ${currentData.state}\n` +
              `• **Pay By**: ${currentData.whopay === "Client" ? "Patient (Self Pay)" : currentData.whopay}\n\n` +
              `The patient record is now active in SmartCare. What would you like to do next?`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ Registration could not be completed: ${result?.message || "Unknown error"}. Please verify details or try again.`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_SAVE", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
        }
        return;
      }
    },
    [session, pushBotMessage, cancelFlow, startPatientRegistration]
  );

  // 2. Request Investigation Step Handler
  const handleRequestInvestigationStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Investigation request cancelled.");
        return;
      }

      // Step 1: Patient Search
      if (currentStep === "PATIENT_SEARCH") {
        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients && patients.length > 0) {
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pId = p.patientId || p.id || p.patientid;
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.patient_barcode_no || pId;
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PATIENT_${pId}`,
              patientData: { ...p, id: pId, patientId: pId, name: pName, patientName: pName, uhid: pUhid },
            };
          });
          patientOptions.push({
            label: "➕ Register New Patient",
            action: "TRIGGER_FLOW",
            flow: "PATIENT_REGISTRATION",
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient for investigation:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patient found matching "**${cleanInput}**". Would you like to search again or register a new patient?`,
            [
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 1b: Select Patient
      if (currentStep === "SELECT_PATIENT") {
        if (selectedOption?.patientData) {
          const p = selectedOption.patientData;
          currentData.patient = p;
          currentData.patientId = p.patientId || p.id || p.patientid;
          currentData.patientName = p.patientName || p.name || "Patient";
          currentData.uhid = p.uhid || p.patientId || p.id || "N/A";
        } else {
          currentData.patientName = cleanInput;
        }

        // Fetch categories
        setIsTyping(true);
        const categories = await fetchInvestigationCategories();
        setIsTyping(false);

        const categoryOptions = (categories.length > 0 ? categories : DEFAULT_INVESTIGATION_CATEGORIES).map(
          (c) => ({
            label: `${c.icon || "🧪"} ${c.name || c.jobtitle}`,
            value: `CAT_${c.id}_${c.name || c.jobtitle}`,
            catData: c,
          })
        );
        categoryOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "CATEGORY", data: currentData });
        pushBotMessage(
          `Patient: **${currentData.patientName}** (UHID: ${currentData.uhid || "N/A"}).\n\nPlease select the **Investigation Category**:`,
          categoryOptions
        );
        return;
      }

      // Step 2: Category Selected
      if (currentStep === "CATEGORY") {
        const cat = selectedOption?.catData || {
          id: 5,
          name: cleanInput.replace(/^CAT_\d+_/i, "") || "Pathlab",
        };
        currentData.categoryId = cat.id || 5;
        currentData.categoryName = cat.name || cat.jobtitle || "Pathlab";

        setIsTyping(true);
        const tests = await fetchInvestigationTests(currentData.categoryId, currentData.categoryName);
        setIsTyping(false);

        const testOptions = tests.slice(0, 6).map((t) => ({
          label: t.name,
          value: `TEST_${t.id}_${t.name}`,
          testData: t,
        }));
        testOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "TEST", data: currentData });
        pushBotMessage(
          `Category: **${currentData.categoryName}**.\n\nPlease select the specific **Investigation Test**:`,
          testOptions
        );
        return;
      }

      // Step 3: Test Selected
      if (currentStep === "TEST") {
        const test = selectedOption?.testData || {
          id: 101,
          name: cleanInput.replace(/^TEST_\d+_/i, "") || "Complete Blood Count (CBC)",
          parameters: [],
        };
        currentData.testId = test.id;
        currentData.testName = test.name;

        // Fetch parameters
        setIsTyping(true);
        const parameters = await fetchInvestigationParameters(
          test.id,
          currentData.patient?.gender || "Male",
          test.parameters || []
        );
        setIsTyping(false);

        currentData.parameters = parameters;

        setSession({ ...session, step: "PRIORITY", data: currentData });
        pushBotMessage(
          `Selected Test: **${currentData.testName}** (${parameters.length} test parameters included).\n\nIs this an **Urgent / STAT** investigation?`,
          [
            { label: "Normal / Routine", value: "Routine" },
            { label: "🚨 Urgent / STAT", value: "Urgent", variant: "cancel" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 4: Priority Selected
      if (currentStep === "PRIORITY") {
        currentData.priority = cleanInput.includes("Urgent") ? "Urgent" : "Routine";
        currentData.isUrgent = currentData.priority === "Urgent";

        // Fetch Doctors
        setIsTyping(true);
        const doctors = await fetchDoctors(0);
        setIsTyping(false);

        const doctorOptions = doctors.slice(0, 5).map((d) => ({
          label: `Dr. ${d.name || d.practitionerName}`,
          value: `DOC_${d.id}`,
          docData: d,
        }));
        doctorOptions.push({ label: "Duty / RMO Doctor", value: "DOC_0" });
        doctorOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "PRACTITIONER", data: currentData });
        pushBotMessage(
          `Priority set to **${currentData.priority}**.\n\nPlease select the **Referring Practitioner / Doctor**:`,
          doctorOptions
        );
        return;
      }

      // Step 5: Practitioner Selected
      if (currentStep === "PRACTITIONER") {
        if (selectedOption?.docData) {
          currentData.doctorId = selectedOption.docData.id;
          currentData.doctorName = `Dr. ${selectedOption.docData.name || selectedOption.docData.practitionerName}`;
        } else {
          currentData.doctorId = 0;
          currentData.doctorName = cleanInput.replace(/^DOC_/i, "") || "Duty Doctor";
        }

        setSession({ ...session, step: "ADVICE", data: currentData });
        pushBotMessage(
          `Practitioner: **${currentData.doctorName}**.\n\nPlease select the **Advice Language / Remarks** (or click Skip):`,
          [
            { label: "Skip Advice", value: "SKIP_ADVICE" },
            { label: "English", value: "English" },
            { label: "Hindi", value: "Hindi" },
            { label: "Marathi", value: "Marathi" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 6: Advice & Confirmation Summary
      if (currentStep === "ADVICE") {
        currentData.adviceLanguage = cleanInput === "SKIP_ADVICE" ? "English" : cleanInput;
        currentData.advice = cleanInput === "SKIP_ADVICE" ? "" : "Advised for diagnostic evaluation";

        setSession({ ...session, step: "CONFIRMATION", data: currentData });
        pushBotMessage(
          `🔬 **Request Investigation Summary**:\n\n` +
          `• **Patient**: ${currentData.patientName} (UHID: ${currentData.uhid || "N/A"})\n` +
          `• **Category**: ${currentData.categoryName}\n` +
          `• **Test Name**: ${currentData.testName}\n` +
          `• **Parameters**: ${currentData.parameters?.length || 1} parameter(s)\n` +
          `• **Priority**: ${currentData.priority === "Urgent" ? "🚨 Urgent" : "Routine"}\n` +
          `• **Referring Doctor**: ${currentData.doctorName}\n` +
          `• **Date & Time**: ${currentData.dateTime}\n\n` +
          `Would you like to submit this investigation request to SmartCare?`,
          [
            { label: "✅ Save Investigation Request", value: "CONFIRM_SAVE", variant: "primary" },
            { label: "🔄 Start Over", value: "START_OVER", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 7: Submit to API
      if (currentStep === "CONFIRMATION") {
        if (cleanInput === "START_OVER" || cleanInput.includes("Start Over")) {
          startRequestInvestigation();
          return;
        }
        if (cleanInput === "CONFIRM_SAVE" || cleanInput.includes("Save")) {
          setIsTyping(true);
          const result = await submitRequestInvestigation({
            patientId: currentData.patientId,
            patientName: currentData.patientName,
            selectedTests: [
              {
                id: currentData.testId,
                name: currentData.testName,
                departmentId: currentData.categoryId,
                department: currentData.categoryName,
                isUrgent: currentData.isUrgent,
                indications: currentData.priority,
                parameters: currentData.parameters || [],
              },
            ],
            practitionerId: currentData.doctorId,
            practitionerName: currentData.doctorName,
            advice: currentData.advice,
            adviceLanguage: currentData.adviceLanguage,
            requestDate: currentData.dateTime,
          });
          setIsTyping(false);

          if (result && result.success) {
            setSession(initialSession);
            pushBotMessage(
              `🎉 **Investigation Request Created Successfully!**\n\n` +
              `• **Request ID**: \`${result.requestId || "REQ-" + Date.now().toString().slice(-6)}\`\n` +
              `• **Patient**: ${currentData.patientName}\n` +
              `• **Test**: ${currentData.testName}\n` +
              `• **Department**: ${currentData.categoryName}\n` +
              `• **Status**: Pending Sample Collection / Processing\n\n` +
              `The request has been routed to the laboratory department.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ Investigation request failed: ${result?.message || "Internal error"}. Please try again.`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_SAVE", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
        }
      }
    },
    [session, pushBotMessage, cancelFlow, startRequestInvestigation]
  );

  // 3. OPD Booking Step Handler
  const handleOpdBookingStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("OPD booking cancelled.");
        return;
      }

      if (cleanInput === "SEARCH_AGAIN") {
        setSession({ active: true, flowType: "OPD_BOOKING", step: "PATIENT_SEARCH", data: {} });
        pushBotMessage(
          "Please enter the **Patient Name, UHID** to search:",
          [
            { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      const formatDoctorLabel = (rawName) => {
        const name = String(rawName || "Doctor").trim();
        return /^dr\.?\s/i.test(name) ? name : `Dr. ${name}`;
      };

      const formatDisplayDate = (dateStr) => {
        if (!dateStr) return "";
        const parts = String(dateStr).split("T")[0].split("-");
        if (parts.length === 3 && parts[0].length === 4) {
          return `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
        return dateStr;
      };

      // Step 1: Patient Search
      if (currentStep === "PATIENT_SEARCH") {
        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients && patients.length > 0) {
          const normalizedCandidates = patients.slice(0, 5).map((p) => {
            const pId = p.patientId || p.id || p.patientid;
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.patient_barcode_no || pId;
            return { ...p, id: pId, patientId: pId, name: pName, patientName: pName, uhid: pUhid };
          });
          currentData.candidatePatients = normalizedCandidates;

          const patientOptions = normalizedCandidates.map((p) => ({
            label: `👤 ${p.name} (${p.uhid})`,
            value: `PATIENT_${p.id}`,
            patientData: p,
          }));
          patientOptions.push({
            label: "➕ Register New Patient",
            action: "TRIGGER_FLOW",
            flow: "PATIENT_REGISTRATION",
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patient found matching "**${cleanInput}**". Would you like to search again or register a new patient?`,
            [
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 2: Patient Selected -> Validate OPD/IPD Booking & Fetch Doctors Directly
      if (currentStep === "SELECT_PATIENT") {
        let chosenPatient = selectedOption?.patientData || null;
        const candidates = currentData.candidatePatients || [];

        if (!chosenPatient && cleanInput.startsWith("PATIENT_")) {
          const pid = cleanInput.replace("PATIENT_", "");
          chosenPatient = candidates.find((p) => String(p.id) === pid) || null;
        }

        if (!chosenPatient && cleanInput) {
          const q = cleanInput.toLowerCase();
          const matched = candidates.filter(
            (p) =>
              String(p.name || "").toLowerCase().includes(q) ||
              String(p.uhid || "").toLowerCase().includes(q)
          );
          if (matched.length === 1) {
            chosenPatient = matched[0];
          } else if (matched.length > 1) {
            const matchOpts = matched.map((p) => ({
              label: `👤 ${p.name} (${p.uhid})`,
              value: `PATIENT_${p.id}`,
              patientData: p,
            }));
            matchOpts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
            pushBotMessage(
              `Found **${matched.length} matching patients** for "**${cleanInput}**". Please click to select:`,
              matchOpts
            );
            return;
          }
        }

        if (!chosenPatient || !chosenPatient.id) {
          const retryOpts = candidates.map((p) => ({
            label: `👤 ${p.name} (${p.uhid})`,
            value: `PATIENT_${p.id}`,
            patientData: p,
          }));
          retryOpts.push({ label: "🔍 Search Again", value: "SEARCH_AGAIN" });
          retryOpts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
          pushBotMessage(
            "⚠️ Please select a patient from the list below (or search again):",
            retryOpts
          );
          return;
        }

        currentData.patient = chosenPatient;
        currentData.patientId = chosenPatient.id;
        currentData.patientName = chosenPatient.name;

        const today = getTodayDate();
        currentData.date = today;

        setIsTyping(true);
        const [bookingStatus, doctors] = await Promise.all([
          checkPatientOpdAndIpdStatus(currentData.patientId, today),
          fetchDoctors(0),
        ]);
        setIsTyping(false);

        if (bookingStatus.isAdmitted) {
          pushBotMessage(
            `⚠️ **Patient Already Admitted in IPD!**\n\n` +
            `Patient **${currentData.patientName}** is currently admitted in IPD${bookingStatus.admissionRecordId ? ` (Record ID: \`#${bookingStatus.admissionRecordId}\`)` : ""}.\n` +
            `Cannot book a new OPD appointment while the patient is admitted in IPD.`,
            [
              { label: "🔍 Select Another Patient", value: "SEARCH_AGAIN", variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        if (bookingStatus.isOpdBooked) {
          pushBotMessage(
            `⚠️ **OPD Appointment Already Booked Today!**\n\n` +
            `Patient **${currentData.patientName}** already has an OPD appointment booked for today (${formatDisplayDate(today)})` +
            `${bookingStatus.bookedDoctor ? ` with **${formatDoctorLabel(bookingStatus.bookedDoctor)}**` : ""}` +
            `${bookingStatus.bookedTime ? ` at **${bookingStatus.bookedTime}**` : ""}.\n` +
            `Duplicate OPD booking on the same day is not allowed.`,
            [
              { label: "🔍 Select Another Patient", value: "SEARCH_AGAIN", variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        currentData.allDoctors = Array.isArray(doctors) ? doctors : [];
        const formatDoctorOptionLabel = (d) => {
          const base = formatDoctorLabel(d.name || d.practitionerName);
          const spec = (d.specializationName || "").trim();
          return spec ? `${base} (${spec})` : base;
        };

        const docOptions = currentData.allDoctors.slice(0, 8).map((d) => ({
          label: formatDoctorOptionLabel(d),
          value: `DOC_${d.id}`,
          docData: d,
        }));
        docOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "DOCTOR", data: currentData });
        pushBotMessage(
          `Patient: **${currentData.patientName}** ✓\n\n` +
          `Please select the **Doctor / Consultant** below, or **type the doctor's name / speciality** to search:`,
          docOptions
        );
        return;
      }

      // Step 3: Doctor Selected or Searched -> Fetch Slots
      if (currentStep === "DOCTOR") {
        const formatDoctorOptionLabel = (d) => {
          const base = formatDoctorLabel(d.name || d.practitionerName);
          const spec = (d.specializationName || "").trim();
          return spec ? `${base} (${spec})` : base;
        };

        if (cleanInput === "CHANGE_DOCTOR") {
          const allDocs = currentData.allDoctors && currentData.allDoctors.length > 0
            ? currentData.allDoctors
            : await fetchDoctors(0);
          currentData.allDoctors = allDocs;
          const docOptions = allDocs.slice(0, 8).map((d) => ({
            label: formatDoctorOptionLabel(d),
            value: `DOC_${d.id}`,
            docData: d,
          }));
          docOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
          pushBotMessage(
            `Please select another **Doctor / Consultant** below, or **type the doctor's name / speciality** to search:`,
            docOptions
          );
          return;
        }

        let doc = selectedOption?.docData || null;

        if (!doc && cleanInput.startsWith("DOC_")) {
          const docId = cleanInput.replace("DOC_", "");
          doc = (currentData.allDoctors || []).find((d) => String(d.id) === docId) || null;
        }

        // If user typed a doctor's name or speciality to search
        if (!doc) {
          const query = cleanInput.replace(/^dr\.?\s*/i, "").trim().toLowerCase();
          const allDocs = currentData.allDoctors && currentData.allDoctors.length > 0
            ? currentData.allDoctors
            : await fetchDoctors(0);
          currentData.allDoctors = allDocs;

          const matchedDocs = allDocs.filter((d) => {
            const dName = String(d.name || d.practitionerName || "").toLowerCase();
            const dSpec = String(d.specializationName || "").toLowerCase();
            return dName.includes(query) || dSpec.includes(query);
          });

          if (matchedDocs.length === 0) {
            pushBotMessage(
              `No doctor found matching "**${cleanInput}**". Please type another doctor's name or select from the list:`,
              [
                ...allDocs.slice(0, 5).map((d) => ({
                  label: formatDoctorOptionLabel(d),
                  value: `DOC_${d.id}`,
                  docData: d,
                })),
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }

          if (matchedDocs.length > 1) {
            const searchOptions = matchedDocs.slice(0, 8).map((d) => ({
              label: formatDoctorOptionLabel(d),
              value: `DOC_${d.id}`,
              docData: d,
            }));
            searchOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
            pushBotMessage(
              `Found **${matchedDocs.length} doctors** matching "**${cleanInput}**". Please select the **Doctor / Consultant**:`,
              searchOptions
            );
            return;
          }

          doc = matchedDocs[0];
        }

        currentData.doctorId = doc.id;
        currentData.doctorName = formatDoctorLabel(doc.name || doc.practitionerName || cleanInput);
        currentData.specialityId = doc.specializationId || 0;
        currentData.specialityName = doc.specializationName || "General";

        const today = currentData.date || getTodayDate();
        currentData.date = today;

        setIsTyping(true);
        const slots = await fetchDiarySlots(doc.id, today);
        setIsTyping(false);

        const slotList = Array.isArray(slots) ? slots : (slots?.slots || []);
        // Extra safety check: verify patient isn't already booked in this doctor's diary today
        const alreadyInDoctorDiary = slotList.find(
          (s) =>
            s &&
            Number(s.patient_id) === Number(currentData.patientId) &&
            s.dna !== 1 &&
            Number(s.status) !== 4
        );
        if (alreadyInDoctorDiary) {
          pushBotMessage(
            `⚠️ **OPD Appointment Already Booked Today!**\n\n` +
            `Patient **${currentData.patientName}** already has an appointment with **${currentData.doctorName}** today (${formatDisplayDate(today)}).`,
            [
              { label: "🔍 Select Another Patient", value: "SEARCH_AGAIN", variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        if (slotList.length === 0) {
          pushBotMessage(
            `⚠️ **No Appointment Slots Configured!**\n\n` +
            `**${currentData.doctorName}**${currentData.specialityName ? ` (${currentData.specialityName})` : ""} has **no slots** created for today (${formatDisplayDate(today)}).\n\n` +
            `Please create/book the doctor's diary slots first, or select another **Doctor / Consultant**:`,
            [
              { label: "👨‍⚕️ Select Another Doctor", value: "CHANGE_DOCTOR", variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        const now = new Date();
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        const toMinutes = (timeStr) => {
          const raw = String(timeStr || "").trim();
          const isPM = /pm/i.test(raw);
          const isAM = /am/i.test(raw);
          const parts = raw.replace(/am|pm/gi, "").trim().split(":");
          let h = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10);
          if (isNaN(h) || isNaN(m)) return -1;
          if (isPM && h < 12) h += 12;
          if (isAM && h === 12) h = 0;
          return h * 60 + m;
        };

        const upcomingSlots = slotList.filter((s) => {
          const startMins = toMinutes(s.startTime || s.start_time);
          return startMins >= currentMinutes;
        });

        if (upcomingSlots.length === 0) {
          pushBotMessage(
            `⚠️ **No Upcoming Slots Remaining Today!**\n\n` +
            `All slots for **${currentData.doctorName}** today (${formatDisplayDate(today)}) have already passed.\n\n` +
            `Please select another **Doctor / Consultant**:`,
            [
              { label: "👨‍⚕️ Select Another Doctor", value: "CHANGE_DOCTOR", variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        const availableCount = upcomingSlots.filter((s) => !s.isBooked).length;
        const bookedCount = upcomingSlots.length - availableCount;

        const slotOptions = upcomingSlots.map((s) => {
          const fullSt = s.startTime || s.start_time || "10:00:00";
          const fullEt = s.endTime || s.end_time || "10:15:00";
          const shortSt = String(fullSt).slice(0, 5);
          const shortEt = String(fullEt).slice(0, 5);
          const sid = s.slotId || s.id || s.slot_id || 0;
          const booked = Boolean(s.isBooked);
          return {
            label: `⏰ ${shortSt} - ${shortEt}`,
            subLabel: booked ? "🔴 Booked" : "🟢 Available",
            value: booked ? `BOOKED_${sid}` : `SLOT_${sid}`,
            variant: booked ? "slot-booked" : "slot-available",
            isSlotCard: true,
            disabled: booked,
            slotData: { ...s, slotId: sid, startTime: fullSt, endTime: fullEt },
          };
        });
        slotOptions.push({ label: "👨‍⚕️ Change Doctor", value: "CHANGE_DOCTOR", variant: "secondary", isSlotAction: true });
        slotOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel", isSlotAction: true });

        setSession({ ...session, step: "SLOT", data: currentData });
        if (availableCount === 0) {
          pushBotMessage(
            `⚠️ **All Remaining Slots Are Booked!**\n\n` +
            `Doctor: **${currentData.doctorName}**${currentData.specialityName ? ` (${currentData.specialityName})` : ""}\n` +
            `All **${upcomingSlots.length}** remaining slots for today (${formatDisplayDate(today)}) are already booked. Please select another Doctor / Consultant:`,
            slotOptions
          );
        } else {
          pushBotMessage(
            `Doctor: **${currentData.doctorName}**${currentData.specialityName ? ` (${currentData.specialityName})` : ""}\n\n` +
            `Select an appointment slot for **Today (${formatDisplayDate(today)})** — 🟢 **${availableCount} Available** | 🔴 **${bookedCount} Booked**:`,
            slotOptions
          );
        }
        return;
      }

      // Step 4: Slot Selected -> Fetch Charges
      if (currentStep === "SLOT") {
        if (cleanInput === "CHANGE_DOCTOR") {
          const formatDoctorOptionLabel = (d) => {
            const base = formatDoctorLabel(d.name || d.practitionerName);
            const spec = (d.specializationName || "").trim();
            return spec ? `${base} (${spec})` : base;
          };
          const allDocs = currentData.allDoctors && currentData.allDoctors.length > 0
            ? currentData.allDoctors
            : await fetchDoctors(0);
          currentData.allDoctors = allDocs;
          const docOptions = allDocs.slice(0, 8).map((d) => ({
            label: formatDoctorOptionLabel(d),
            value: `DOC_${d.id}`,
            docData: d,
          }));
          docOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
          setSession({ ...session, step: "DOCTOR", data: currentData });
          pushBotMessage(
            `Please select another **Doctor / Consultant** below, or **type the doctor's name / speciality** to search:`,
            docOptions
          );
          return;
        }

        if (selectedOption?.disabled || cleanInput.startsWith("BOOKED_")) {
          pushBotMessage("⚠️ This slot is already booked. Please select an **Available** slot.");
          return;
        }

        const slot = selectedOption?.slotData || { slotId: 0, startTime: "10:00:00", endTime: "10:15:00" };
        currentData.slot = slot;
        currentData.slotId = slot.slotId || slot.slot_id || slot.id || 0;
        currentData.startTime = slot.startTime || slot.start_time || "10:00:00";
        currentData.endTime = slot.endTime || slot.end_time || "10:15:00";
        currentData.duration = slot.duration || "00:10";

        setIsTyping(true);
        const charges = await fetchDoctorCharges(currentData.doctorId, currentData.patient);
        setIsTyping(false);

        const chargeOptions = charges.map((c) => {
          const cName = c.name || c.chargeName || "Consultation";
          return {
            label: `₹${c.amount} - ${cName}`,
            value: `CHG_${c.id}`,
            chargeData: { ...c, name: cName, chargeName: cName },
          };
        });
        if (chargeOptions.length === 0) {
          chargeOptions.push({ label: "₹500 - General Consultation", value: "CHG_DEFAULT", chargeData: { id: 1, name: "Consultation", chargeName: "Consultation", amount: 500 } });
        }
        chargeOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "CHARGE", data: currentData });
        pushBotMessage(
          `Slot selected: **${currentData.startTime} - ${currentData.endTime}**.\n\nPlease select the consultation charge:`,
          chargeOptions
        );
        return;
      }

      // Step 5: Charge Selected -> Summary
      if (currentStep === "CHARGE") {
        const charge = selectedOption?.chargeData || { id: 1, name: "Consultation", chargeName: "Consultation", amount: 500 };
        const resolvedChargeName = charge.name || charge.chargeName || "Consultation";
        currentData.charge = { ...charge, name: resolvedChargeName, chargeName: resolvedChargeName };
        currentData.chargeId = charge.id;
        currentData.chargeAmount = charge.amount;

        const resolvedWhopay = currentData.patient?.whopay || currentData.patient?.whoPay || "Client";
        const whopayDisplay = resolvedWhopay === "Client" ? "Self (Client)" : resolvedWhopay;

        setSession({ ...session, step: "CONFIRMATION", data: currentData });
        pushBotMessage(
          `📋 **OPD Appointment Summary**:\n\n` +
          `• **Patient**: ${currentData.patientName}\n` +
          `• **Doctor**: ${currentData.doctorName}\n` +
          `• **Speciality**: ${currentData.specialityName || "General"}\n` +
          `• **Date & Slot**: ${formatDisplayDate(currentData.date)} at ${currentData.startTime}\n` +
          `• **Who will Pay**: ${whopayDisplay}\n` +
          `• **Fee**: ₹${currentData.chargeAmount} (${resolvedChargeName})\n\n` +
          `Would you like to confirm and book this appointment?`,
          [
            { label: "✅ Confirm & Book", value: "CONFIRM_BOOK", variant: "primary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 6: Confirm Booking
      if (currentStep === "CONFIRMATION") {
        if (cleanInput === "CHANGE_DOCTOR") {
          const allDocs = currentData.allDoctors && currentData.allDoctors.length > 0
            ? currentData.allDoctors
            : await fetchDoctors(0);
          currentData.allDoctors = allDocs;
          const docOptions = allDocs.slice(0, 8).map((d) => {
            const base = formatDoctorLabel(d.name || d.practitionerName);
            const spec = (d.specializationName || "").trim();
            return {
              label: spec ? `${base} (${spec})` : base,
              value: `DOC_${d.id}`,
              docData: d,
            };
          });
          docOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
          setSession({ ...session, step: "DOCTOR", data: currentData });
          pushBotMessage(
            `Please select another **Doctor / Consultant** below, or **type the doctor's name / speciality** to search:`,
            docOptions
          );
          return;
        }
        if (cleanInput === "CONFIRM_BOOK" || cleanInput.includes("Confirm")) {
          setIsTyping(true);
          const availCheck = await checkSlotAvailability(
            currentData.doctorId,
            currentData.date,
            currentData.startTime,
            currentData.endTime
          );
          if (availCheck && availCheck.available === false) {
            setIsTyping(false);
            pushBotMessage(
              `⚠️ **Appointment Already Booked For Selected Slot!**\n\n${availCheck.message || "This slot was just booked by someone else. Please select another slot or doctor."}`,
              [
                { label: "👨‍⚕️ Select Another Doctor", value: "CHANGE_DOCTOR", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          const result = await bookOpdAppointment({
            patient_id: currentData.patientId,
            patientname: currentData.patientName,
            practitioner_id: currentData.doctorId,
            practitioner_name: currentData.doctorName,
            condition_id: currentData.specialityId || 0,
            commencing: currentData.date,
            starttime: currentData.startTime,
            endtime: currentData.endTime,
            duration: currentData.duration || "00:10",
            apmslotid: currentData.slotId || 0,
            charge_id: currentData.chargeId,
            charge_name: currentData.charge?.chargeName || "Consultation",
            appointment_charge: currentData.chargeAmount,
            whopay: currentData.patient?.whopay || currentData.patient?.whoPay || "Client",
          });
          setIsTyping(false);

          if (result && result.success) {
            setSession(initialSession);
            pushBotMessage(
              `🎉 **OPD Appointment Booked Successfully!**\n\n` +
              `• **Appointment ID**: \`${result.appointmentId || "OPD-" + Date.now().toString().slice(-6)}\`\n` +
              `• **Patient**: ${currentData.patientName}\n` +
              `• **Doctor**: ${currentData.doctorName}\n` +
              `• **Time**: ${formatDisplayDate(currentData.date)} ${currentData.startTime}\n\n` +
              `The appointment has been scheduled on the doctor's diary.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ Booking failed: ${result?.message || "Slot unavailable"}. Please try another slot or doctor.`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_BOOK", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
        }
      }
    },
    [session, pushBotMessage, cancelFlow]
  );

  // 4. IPD Admission Step Handler
  const handleIpdAdmissionStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("IPD admission cancelled.");
        return;
      }

      // Step 1: Patient Search
      if (currentStep === "PATIENT_SEARCH") {
        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients && patients.length > 0) {
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pId = p.patientId || p.id || p.patientid;
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.patient_barcode_no || pId;
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PATIENT_${pId}`,
              patientData: { ...p, id: pId, patientId: pId, name: pName, patientName: pName, uhid: pUhid },
            };
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "CHECK_ADMISSION", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient to admit:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patient found matching "**${cleanInput}**". Would you like to search again or register a new patient?`,
            [
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 2: Check Admission Status & Fetch Wards
      if (currentStep === "CHECK_ADMISSION") {
        const p = selectedOption?.patientData;
        if (!p) {
          cancelFlow("Patient selection required.");
          return;
        }

        setIsTyping(true);
        const admitCheck = await checkPatientAdmitStatus(p.id);
        setIsTyping(false);

        if (admitCheck.isAdmitted) {
          pushBotMessage(
            `⚠️ **Patient Already Admitted!**\n\nPatient **${p.name}** is currently admitted under Admission Record ID \`#${admitCheck.admissionRecordId}\`. Cannot create a duplicate admission.`,
            [{ label: "❌ Close Flow", value: "CANCEL", variant: "cancel" }]
          );
          return;
        }

        currentData.patient = p;
        currentData.patientId = p.id;
        currentData.patientName = p.name;

        setIsTyping(true);
        const wards = await fetchWards();
        setIsTyping(false);

        const wardOptions = wards.slice(0, 6).map((w) => ({
          label: `${w.name} (${w.category || "General"})`,
          value: `WARD_${w.id}`,
          wardData: w,
        }));
        wardOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "WARD", data: currentData });
        pushBotMessage(
          `Patient: **${currentData.patientName}** is clear for admission.\n\nPlease select the **Ward**:`,
          wardOptions
        );
        return;
      }

      // Step 3: Ward Selected -> Fetch Beds
      if (currentStep === "WARD") {
        const ward = selectedOption?.wardData || { id: 1, name: cleanInput };
        currentData.wardId = ward.id;
        currentData.wardName = ward.name;

        setIsTyping(true);
        const beds = await fetchAvailableBeds(ward.id);
        setIsTyping(false);

        const bedOptions = beds.slice(0, 6).map((b) => ({
          label: `🛏️ Bed ${b.bed_no || b.name}`,
          value: `BED_${b.id}`,
          bedData: b,
        }));
        if (bedOptions.length === 0) {
          bedOptions.push({ label: "🛏️ General Bed 1", value: "BED_1", bedData: { id: 1, bed_no: "1" } });
        }
        bedOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "BED", data: currentData });
        pushBotMessage(
          `Ward: **${currentData.wardName}**.\n\nPlease select an available **Bed**:`,
          bedOptions
        );
        return;
      }

      // Step 4: Bed Selected -> Summary
      if (currentStep === "BED") {
        const bed = selectedOption?.bedData || { id: 1, bed_no: "1" };
        currentData.bedId = bed.id;
        currentData.bedNo = bed.bed_no || bed.name || "1";

        setSession({ ...session, step: "CONFIRMATION", data: currentData });
        pushBotMessage(
          `🏨 **IPD Admission Summary**:\n\n` +
          `• **Patient**: ${currentData.patientName}\n` +
          `• **Ward**: ${currentData.wardName}\n` +
          `• **Bed No**: Bed ${currentData.bedNo}\n` +
          `• **Admission Date**: ${getTodayDate().split("-").reverse().join("-")}\n\n` +
          `Would you like to complete admission for this patient?`,
          [
            { label: "✅ Confirm & Admit", value: "CONFIRM_ADMIT", variant: "primary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 5: Submit IPD Admission
      if (currentStep === "CONFIRMATION") {
        if (cleanInput === "CONFIRM_ADMIT" || cleanInput.includes("Admit")) {
          setIsTyping(true);
          const payload = buildIpdAdmissionPayload({
            patientId: currentData.patientId,
            wardId: currentData.wardId,
            bedId: currentData.bedId,
            admissionDate: getTodayDate(),
          });
          const result = await admitPatientToIpd(payload);
          setIsTyping(false);

          if (result && result.success) {
            setSession(initialSession);
            pushBotMessage(
              `🎉 **Patient Admitted to IPD Successfully!**\n\n` +
              `• **Admission No**: \`#${result.admissionId || "IPD-" + Date.now().toString().slice(-6)}\`\n` +
              `• **Patient**: ${currentData.patientName}\n` +
              `• **Ward & Bed**: ${currentData.wardName} • Bed ${currentData.bedNo}\n\n` +
              `The inpatient record and bed allocation are now live in SmartCare.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ IPD Admission failed: ${result?.message || "Bed allocation error"}.`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_ADMIT", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
        }
      }
    },
    [session, pushBotMessage, cancelFlow]
  );

  // 5. Forgot Password / Account Recovery Step Handler
  const handleForgotPasswordStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Password recovery cancelled.");
        return;
      }

      if (cleanInput === "START_OVER" || cleanInput.includes("Start Over")) {
        startForgotPassword();
        return;
      }

      // Step 1: User ID
      if (currentStep === "USER_ID") {
        if (!cleanInput) {
          pushBotMessage("⚠️ Please enter your User ID / Username to proceed:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }
        currentData.userId = cleanInput;
        setSession({ ...session, step: "MOBILE", data: currentData });
        pushBotMessage(
          `User ID: **${cleanInput}**.\n\nPlease enter your registered **10-digit Mobile Number** to receive the OTP:`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 2: Mobile Number & Send OTP
      if (currentStep === "MOBILE" || cleanInput === "RETRY_SEND_OTP") {
        const digits = cleanInput === "RETRY_SEND_OTP" ? currentData.mobile : cleanInput.replace(/\D/g, "");
        if (!digits || digits.length !== 10) {
          pushBotMessage("⚠️ Please enter a valid 10-digit mobile number (e.g. *9876543210*):", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }
        currentData.mobile = digits;

        setIsTyping(true);
        const result = await sendPasswordResetOtp({
          userId: currentData.userId,
          mobile: currentData.mobile,
        });
        setIsTyping(false);

        if (result && result.success) {
          setSession({ ...session, step: "VERIFY_OTP", data: currentData });
          pushBotMessage(
            `📲 **OTP Sent Successfully!**\n\n` +
            `A verification OTP has been sent to **+91-XXXXXX${currentData.mobile.slice(-4)}** for User ID **${currentData.userId}**.\n\n` +
            `Please enter the **OTP** received on your mobile:`,
            [
              { label: "🔄 Resend OTP", value: "RESEND_OTP" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        } else {
          pushBotMessage(
            `⚠️ Could not send OTP: ${result?.message || "Failed to dispatch OTP"}.\n\nPlease check your User ID and Mobile Number, or try again.`,
            [
              { label: "🔄 Try Again", value: "RETRY_SEND_OTP", variant: "primary" },
              { label: "🔄 Start Over", value: "START_OVER", variant: "secondary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 3: Verify OTP or Resend
      if (currentStep === "VERIFY_OTP") {
        if (cleanInput === "RESEND_OTP") {
          setIsTyping(true);
          const resendResult = await sendPasswordResetOtp({
            userId: currentData.userId,
            mobile: currentData.mobile,
          });
          setIsTyping(false);

          if (resendResult && resendResult.success) {
            pushBotMessage(
              `📲 **OTP Resent Successfully!**\n\nPlease enter the new OTP received on **+91-XXXXXX${currentData.mobile.slice(-4)}**:`,
              [
                { label: "🔄 Resend OTP", value: "RESEND_OTP" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          } else {
            pushBotMessage(`⚠️ Resend OTP failed: ${resendResult?.message || "Try again"}.`, [
              { label: "🔄 Resend OTP", value: "RESEND_OTP" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]);
          }
          return;
        }

        const otpDigits = cleanInput.replace(/\D/g, "");
        if (!otpDigits || otpDigits.length < 4) {
          pushBotMessage("⚠️ Please enter the complete OTP received on your mobile:", [
            { label: "🔄 Resend OTP", value: "RESEND_OTP" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        currentData.otp = otpDigits;
        setIsTyping(true);
        const verifyResult = await verifyPasswordResetOtp({
          userOtp: otpDigits,
          userId: currentData.userId,
          mobile: currentData.mobile,
        });
        setIsTyping(false);

        if (verifyResult && verifyResult.success) {
          setSession({ ...session, step: "NEW_PASSWORD", data: currentData });
          pushBotMessage(
            `✅ **OTP Verified Successfully!** 🎉\n\n` +
            `**Step 2 of 2 — Set New Password**\n\n` +
            `Please enter your **New Password**:\n\n` +
            `*(Requirements: 8 to 12 characters, at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character like @, #, $, %)*`,
            [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
          );
        } else {
          pushBotMessage(
            `⚠️ OTP verification failed: ${verifyResult?.message || "Invalid OTP"}. Please check the code and try again:`,
            [
              { label: "🔄 Resend OTP", value: "RESEND_OTP" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 4: New Password Input
      if (currentStep === "NEW_PASSWORD") {
        if (!validatePasswordFormat(cleanInput)) {
          pushBotMessage(
            `⚠️ Password does not meet security requirements:\n\n` +
            `• Length must be **8 to 12 characters**\n` +
            `• Must contain at least **1 uppercase letter (A-Z)**\n` +
            `• Must contain at least **1 lowercase letter (a-z)**\n` +
            `• Must contain at least **1 number (0-9)**\n` +
            `• Must contain at least **1 special character (!@#$%^&*)**\n\n` +
            `Please enter a valid new password:`,
            [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
          );
          return;
        }

        currentData.newPassword = cleanInput;
        setSession({ ...session, step: "CONFIRM_PASSWORD", data: currentData });
        pushBotMessage(
          `Password format confirmed! ✅\n\nPlease **Confirm New Password** by entering it again:`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 5: Confirm Password & Submit Update
      if (currentStep === "CONFIRM_PASSWORD") {
        if (cleanInput !== currentData.newPassword) {
          pushBotMessage(
            `⚠️ Passwords do not match. Please re-enter the new password:`,
            [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
          );
          setSession({ ...session, step: "NEW_PASSWORD", data: currentData });
          return;
        }

        setIsTyping(true);
        const updateResult = await updateAccountPassword({
          password: cleanInput,
          mobile: currentData.mobile,
          userId: currentData.userId,
        });
        setIsTyping(false);

        if (updateResult && updateResult.success) {
          setSession(initialSession);
          pushBotMessage(
            `🎉 **Password Reset Successfully!** 🔑\n\n` +
            `Your SmartCare account password has been updated securely.\n\n` +
            `• **User ID**: \`${currentData.userId}\`\n` +
            `• **Mobile**: +91-XXXXXX${currentData.mobile.slice(-4)}\n` +
            `• **Status**: Active & Secured\n\n` +
            `You can now use your new password to log in. What would you like to do next?`,
            [
              { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
            ]
          );
        } else {
          pushBotMessage(
            `❌ Could not update password: ${updateResult?.message || "Internal error"}. Please try again.`,
            [
              { label: "🔄 Try Again", value: currentData.newPassword, variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }
    },
    [session, pushBotMessage, cancelFlow, startForgotPassword]
  );

  // 6. Patient Vitals Recording Step Handler
  const handleVitalsStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Vitals recording cancelled.");
        return;
      }

      if (cleanInput === "START_OVER" || cleanInput.includes("Start Over")) {
        startVitalsFlow();
        return;
      }

      // Helper to advance to date and time step
      const advanceToDateTime = async (patient) => {
        currentData.patientId =
          patient.clientid ||
          patient.patientId ||
          patient.patient_id ||
          patient.id ||
          patient.primaryPatientId;
        currentData.patientName =
          patient.patient_name ||
          patient.patientName ||
          patient.name ||
          patient.fullname ||
          `${patient.firstname || ""} ${patient.lastname || ""}`.trim();
        currentData.uhid = patient.uhid || patient.clientid || patient.patient_barcode_no || "";
        currentData.admissionId =
          patient.admissionid ||
          patient.admissionId ||
          patient.addmissionId ||
          patient.ipd_admission_id ||
          0;
        currentData.findings = currentData.findings || {};

        // Fetch vitals master list from SmartCare API
        const masterList = await fetchVitalsMaster();
        currentData.vitalsMasterList = masterList || DEFAULT_VITALS_MASTER;

        setSession({ ...session, step: "DATE_TIME", data: currentData });
        pushBotMessage(
          `Selected Patient: **${currentData.patientName}** *(UHID: ${currentData.uhid || currentData.patientId})*\n\n` +
          `**Step 2 of 8: Date & Time** 🕒\n` +
          `Please select or confirm the recording date & time:`,
          [
            { label: "📅 Now (Current Date & Time)", value: "USE_NOW", variant: "primary" },
            { label: "📅 Today Only", value: "TODAY" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Step 1: PATIENT_SEARCH
      if (currentStep === "PATIENT_SEARCH") {
        if (cleanInput === "USE_CURRENT_PATIENT" && currentData.currentPatient) {
          await advanceToDateTime(currentData.currentPatient);
          return;
        }

        if (!cleanInput) {
          pushBotMessage("Please enter a valid Patient Name, UHID:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients.length === 1) {
          await advanceToDateTime(patients[0]);
        } else if (patients.length > 1) {
          currentData.candidatePatients = patients;
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.clientid || p.patient_barcode_no || p.id || "";
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PATIENT_${p.id || p.clientid || p.patientId || p.primaryPatientId}`,
              patient: p,
            };
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient for recording vitals:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patient found matching "**${cleanInput}**". Would you like to search again?`,
            [
              { label: "🔄 Search Again", value: "START_OVER" },
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 1.5: SELECT_PATIENT
      if (currentStep === "SELECT_PATIENT") {
        let chosenPatient = null;
        if (selectedOption?.patient) {
          chosenPatient = selectedOption.patient;
        } else if (cleanInput.startsWith("PATIENT_")) {
          const pid = cleanInput.replace("PATIENT_", "");
          chosenPatient = currentData.candidatePatients?.find(
            (p) => String(p.id || p.clientid || p.primaryPatientId) === pid
          );
        }

        if (!chosenPatient && currentData.candidatePatients?.length > 0) {
          chosenPatient = currentData.candidatePatients[0];
        }

        if (chosenPatient) {
          await advanceToDateTime(chosenPatient);
        } else {
          pushBotMessage("Please select a patient from the list:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 2: DATE_TIME
      if (currentStep === "DATE_TIME") {
        currentData.date = getTodayDate();
        currentData.time = getCurrentTime();

        setSession({ ...session, step: "TEMP", data: currentData });
        pushBotMessage(
          `Date & Time set to: **${currentData.date.split("-").reverse().join("-")} at ${currentData.time}** ✓\n\n` +
          `**Step 3 of 8: Body Temperature (°F)** 🌡️\n` +
          `*(Normal range: 97.0°F - 99.0°F)*\n\n` +
          `Please enter the patient's temperature in **°F**:`,
          [
            { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 3: TEMP
      if (currentStep === "TEMP") {
        if (cleanInput !== "SKIP" && cleanInput !== "⏭️ Skip") {
          const match = cleanInput.match(/\d+(\.\d+)?/);
          if (!match) {
            pushBotMessage(
              "⚠️ Please enter a valid numeric temperature in **°F** (e.g. *98.6*), or click **Skip**:",
              [
                { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          currentData.findings["Temp F"] = match[0];
        }

        setSession({ ...session, step: "PULSE", data: currentData });
        pushBotMessage(
          `Temperature: **${currentData.findings["Temp F"] ? currentData.findings["Temp F"] + " °F" : "Skipped"}** ✓\n\n` +
          `**Step 4 of 8: Heart Rate / Pulse (HR)** 💓\n` +
          `*(Normal range: 60 - 100 bpm)*\n\n` +
          `Please enter the patient's pulse / heart rate (in bpm):`,
          [
            { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 4: PULSE (HR)
      if (currentStep === "PULSE") {
        if (cleanInput !== "SKIP" && cleanInput !== "⏭️ Skip") {
          const match = cleanInput.match(/\d+/);
          if (!match) {
            pushBotMessage(
              "⚠️ Please enter a valid numeric pulse / heart rate in **bpm** (e.g. *72*), or click **Skip**:",
              [
                { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          currentData.findings["HR"] = match[0];
        }

        setSession({ ...session, step: "BP", data: currentData });
        pushBotMessage(
          `Pulse (HR): **${currentData.findings["HR"] ? currentData.findings["HR"] + " bpm" : "Skipped"}** ✓\n\n` +
          `**Step 5 of 8: Blood Pressure (Sys / Dia BP)** 🩺\n` +
          `*(Normal: 120 / 80 mmHg)*\n\n` +
          `Please enter blood pressure as **Systolic/Diastolic** (e.g. *120/80*):`,
          [
            { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 5: BP
      if (currentStep === "BP") {
        if (cleanInput !== "SKIP" && cleanInput !== "⏭️ Skip") {
          const numbers = cleanInput.match(/\d+/g);
          if (!numbers || numbers.length < 2) {
            pushBotMessage(
              "⚠️ Please enter both **Systolic and Diastolic BP** (e.g. *120/80*), or click **Skip**:",
              [
                { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          currentData.findings["Sys BP"] = numbers[0];
          currentData.findings["Dia BP"] = numbers[1];
        }

        setSession({ ...session, step: "RR", data: currentData });
        const bpText =
          currentData.findings["Sys BP"] && currentData.findings["Dia BP"]
            ? `${currentData.findings["Sys BP"]}/${currentData.findings["Dia BP"]} mmHg`
            : "Skipped";

        pushBotMessage(
          `Blood Pressure: **${bpText}** ✓\n\n` +
          `**Step 6 of 8: Respiratory Rate (RR)** 🫁\n` +
          `*(Normal range: 12 - 20 breaths/min)*\n\n` +
          `Please enter the respiratory rate (breaths/min):`,
          [
            { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 6: RR
      if (currentStep === "RR") {
        if (cleanInput !== "SKIP" && cleanInput !== "⏭️ Skip") {
          const match = cleanInput.match(/\d+/);
          if (!match) {
            pushBotMessage(
              "⚠️ Please enter a valid numeric respiratory rate (e.g. *18*), or click **Skip**:",
              [
                { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          currentData.findings["RR"] = match[0];
        }

        setSession({ ...session, step: "SPO2", data: currentData });
        pushBotMessage(
          `Respiratory Rate: **${currentData.findings["RR"] ? currentData.findings["RR"] + " /min" : "Skipped"}** ✓\n\n` +
          `**Step 7 of 8: Oxygen Saturation (SpO2 %)** 🫀\n` +
          `*(Normal range: 95% - 100%)*\n\n` +
          `Please enter the SpO2 percentage (**%**):`,
          [
            { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 7: SPO2
      if (currentStep === "SPO2") {
        if (cleanInput !== "SKIP" && cleanInput !== "⏭️ Skip") {
          const match = cleanInput.match(/\d+/);
          if (!match) {
            pushBotMessage(
              "⚠️ Please enter a valid numeric SpO2 percentage (e.g. *98*), or click **Skip**:",
              [
                { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          currentData.findings["SpO2"] = match[0];
        }

        setSession({ ...session, step: "RBS", data: currentData });
        pushBotMessage(
          `Oxygen Saturation (SpO2): **${currentData.findings["SpO2"] ? currentData.findings["SpO2"] + "%" : "Skipped"}** ✓\n\n` +
          `**Step 8 of 8: Random Blood Sugar (RBS)** 🩸 *(Optional)*\n` +
          `*(Normal range: 70 - 140 mg/dL)*\n\n` +
          `Please enter the blood sugar level in **mg/dL** (or click Skip if not tested):`,
          [
            { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 8: RBS
      if (currentStep === "RBS") {
        if (cleanInput !== "SKIP" && cleanInput !== "⏭️ Skip") {
          const match = cleanInput.match(/\d+(\.\d+)?/);
          if (!match) {
            pushBotMessage(
              "⚠️ Please enter a valid numeric blood sugar level in **mg/dL** (e.g. *110*), or click **Skip**:",
              [
                { label: "⏭️ Skip", value: "SKIP", variant: "secondary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          currentData.findings["RBS"] = match[0];
        }

        const recordedCount = Object.keys(currentData.findings || {}).length;
        if (recordedCount === 0) {
          pushBotMessage(
            `⚠️ No vital values were entered for **${currentData.patientName}**.\n\n` +
            `Please start over and enter at least one vital sign before saving.`,
            [
              { label: "🔄 Start Over", value: "START_OVER", variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        setSession({ ...session, step: "CONFIRMATION", data: currentData });

        const bpDisplay =
          currentData.findings["Sys BP"] && currentData.findings["Dia BP"]
            ? `${currentData.findings["Sys BP"]}/${currentData.findings["Dia BP"]} mmHg`
            : "Not recorded";

        pushBotMessage(
          `📋 **Patient Vitals Summary *(Save Vitals)*:**\n\n` +
          `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid || "N/A"})*\n` +
          `• 📅 **Date & Time**: ${currentData.date.split("-").reverse().join("-")} at ${currentData.time}\n` +
          `• 🌡️ **Temperature**: ${currentData.findings["Temp F"] ? currentData.findings["Temp F"] + " °F" : "Not recorded"}\n` +
          `• 💓 **Heart Rate (HR)**: ${currentData.findings["HR"] ? currentData.findings["HR"] + " bpm" : "Not recorded"}\n` +
          `• 🩺 **Blood Pressure**: ${bpDisplay}\n` +
          `• 🫁 **Respiratory Rate (RR)**: ${currentData.findings["RR"] ? currentData.findings["RR"] + " /min" : "Not recorded"}\n` +
          `• 🫀 **SpO2**: ${currentData.findings["SpO2"] ? currentData.findings["SpO2"] + "%" : "Not recorded"}\n` +
          `• 🩸 **RBS**: ${currentData.findings["RBS"] ? currentData.findings["RBS"] + " mg/dL" : "Not recorded"}\n\n` +
          `Would you like to save these vitals to the patient's record in SmartCare?`,
          [
            { label: "✅ Save Vitals", value: "CONFIRM_SAVE", variant: "primary" },
            { label: "🔄 Start Over", value: "START_OVER", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 9: CONFIRMATION
      if (currentStep === "CONFIRMATION") {
        if (cleanInput === "CONFIRM_SAVE") {
          setIsTyping(true);
          const saveResult = await savePatientVitals({
            patientId: currentData.patientId,
            admissionId: currentData.admissionId || 0,
            date: currentData.date,
            time: currentData.time,
            findings: currentData.findings,
            vitalsMasterList: currentData.vitalsMasterList,
          });
          setIsTyping(false);

          if (saveResult && saveResult.success) {
            cancelFlow();
            pushBotMessage(
              `✅ **Vitals Saved Successfully!** 🎉\n\n` +
              `Patient **${currentData.patientName}**'s vital signs have been successfully updated in SmartCare.\n\n` +
              `• Recorded on: **${currentData.date.split("-").reverse().join("-")} at ${currentData.time}**\n` +
              `• Data is now live on the Patient Dashboard, IPD Vital Chart, and Treatment History.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ **Failed to Save Vitals**: ${saveResult?.message || "Server error"}. Would you like to retry?`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_SAVE", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
          return;
        }
      }
    },
    [session, pushBotMessage, cancelFlow, startVitalsFlow]
  );

  // 7. Change Advance  Payment Mode Step Handler
  const handlePaymentModeStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Payment mode update cancelled.");
        return;
      }

      if (cleanInput === "START_OVER" || cleanInput.includes("Start Over")) {
        startPaymentModeFlow();
        return;
      }

      // Helper to fetch and display patient transactions
      const loadTransactions = async (patient) => {
        currentData.patientId =
          patient.clientid ||
          patient.patientId ||
          patient.patient_id ||
          patient.id ||
          patient.primaryPatientId;
        currentData.patientName =
          patient.patient_name ||
          patient.patientName ||
          patient.name ||
          patient.fullname ||
          `${patient.firstname || ""} ${patient.lastname || ""}`.trim();
        currentData.uhid = patient.uhid || patient.clientid || patient.patient_barcode_no || "";

        setIsTyping(true);
        let txns = [];
        try {
          txns = await fetchPatientTransactions(currentData.patientId);
        } catch (fetchErr) {
          console.error("fetchPatientTransactions error:", fetchErr);
          txns = [];
        }
        setIsTyping(false);

        // Filter active transactions (non-cancelled)
        const activeTxns = Array.isArray(txns) ? txns.filter((t) => !t.isCancel) : [];
        currentData.transactions = activeTxns;

        if (!activeTxns || activeTxns.length === 0) {
          pushBotMessage(
            `No active receipts or transactions found for **${currentData.patientName}** in Credit Account.`,
            [
              { label: "🔄 Search Another Patient", value: "START_OVER" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        const txnOptions = activeTxns.slice(0, 5).map((t, idx) => {
          const amt = t.credit || t.debit || 0;
          const dt = (t.datetime || "").split(" ")[0] || "";
          const mode = t.payment_mode || "Cash";
          return {
            label: `#${idx + 1} (${mode}) ₹${amt} • ${dt}`,
            value: `TXN_${t.id}`,
            transaction: t,
          };
        });
        txnOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_TRANSACTION", data: currentData });
        pushBotMessage(
          `Found **${activeTxns.length} transaction(s)** for **${currentData.patientName}** *(UHID: ${currentData.uhid})*.\n\n` +
          `**Step 2 of 3: Select Transaction** 🧾\n` +
          `Please select which transaction's payment mode you wish to change:`,
          txnOptions
        );
      };

      // Step 1: PATIENT_SEARCH
      if (currentStep === "PATIENT_SEARCH") {
        if (cleanInput === "USE_CURRENT_PATIENT" && currentData.currentPatient) {
          await loadTransactions(currentData.currentPatient);
          return;
        }

        if (!cleanInput) {
          pushBotMessage("Please enter a valid Patient Name, UHID:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients.length === 1) {
          await loadTransactions(patients[0]);
        } else if (patients.length > 1) {
          currentData.candidatePatients = patients;
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.clientid || p.patient_barcode_no || p.id || "";
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PATIENT_${p.id || p.clientid || p.patientId || p.primaryPatientId}`,
              patient: p,
            };
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patient found matching "**${cleanInput}**". Would you like to search again?`,
            [
              { label: "🔄 Search Again", value: "START_OVER" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 1.5: SELECT_PATIENT
      if (currentStep === "SELECT_PATIENT") {
        let chosenPatient = null;
        if (selectedOption?.patient) {
          chosenPatient = selectedOption.patient;
        } else if (cleanInput.startsWith("PATIENT_")) {
          const pid = cleanInput.replace("PATIENT_", "");
          chosenPatient = currentData.candidatePatients?.find(
            (p) => String(p.id || p.clientid || p.primaryPatientId) === pid
          );
        }

        if (!chosenPatient && currentData.candidatePatients?.length > 0) {
          chosenPatient = currentData.candidatePatients[0];
        }

        if (chosenPatient) {
          await loadTransactions(chosenPatient);
        } else {
          pushBotMessage("Please select a patient from the list:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 2: SELECT_TRANSACTION
      if (currentStep === "SELECT_TRANSACTION") {
        let chosenTxn = null;
        if (selectedOption?.transaction) {
          chosenTxn = selectedOption.transaction;
        } else if (cleanInput.startsWith("TXN_")) {
          const tid = cleanInput.replace("TXN_", "");
          chosenTxn = currentData.transactions?.find((t) => String(t.id) === tid);
        } else {
          const numMatch = cleanInput.match(/\d+/);
          if (numMatch && currentData.transactions) {
            chosenTxn = currentData.transactions.find((t) => String(t.id) === numMatch[0]);
          }
        }

        if (!chosenTxn && currentData.transactions?.length > 0) {
          chosenTxn = currentData.transactions[0];
        }

        if (!chosenTxn) {
          pushBotMessage("Please select a valid transaction from the list:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        currentData.selectedTxn = chosenTxn;
        const currentMode = chosenTxn.payment_mode || "Cash";
        const amt = chosenTxn.credit || chosenTxn.debit || 0;

        const modeOptions = PAYMENT_MODES.map((m) => ({
          label: m.value === currentMode ? `${m.label} (Current)` : m.label,
          value: m.value,
          variant: m.value === currentMode ? "secondary" : "default",
        }));
        modeOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "CHOOSE_PAYMODE", data: currentData });
        pushBotMessage(
          `Selected Transaction: **#${chosenTxn.id}**\n` +
          `• **Date & Time**: ${chosenTxn.datetime || "N/A"}\n` +
          `• **Amount**: ₹${amt} (${chosenTxn.credit ? "Credit/Advance" : "Debit/Refund"})\n` +
          `• **Current Payment Mode**: **${currentMode}**\n\n` +
          `**Step 3 of 3: Select New Payment Mode** 💳\n` +
          `Choose the new payment mode for this transaction:`,
          modeOptions
        );
        return;
      }

      // Step 3: CHOOSE_PAYMODE
      if (currentStep === "CHOOSE_PAYMODE") {
        let newMode = cleanInput;
        const matchedMode = PAYMENT_MODES.find(
          (m) =>
            m.value.toLowerCase() === cleanInput.toLowerCase() ||
            m.label.toLowerCase().includes(cleanInput.toLowerCase())
        );
        if (matchedMode) {
          newMode = matchedMode.value;
        }

        currentData.newPaymentMode = newMode;
        setSession({ ...session, step: "CONFIRMATION", data: currentData });

        const txn = currentData.selectedTxn;
        const amt = txn.credit || txn.debit || 0;

        pushBotMessage(
          `📋 **Confirm Payment Mode Update *(View Credit Account)*:**\n\n` +
          `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid || "N/A"})*\n` +
          `• 🧾 **Transaction ID**: #${txn.id}\n` +
          `• 📅 **Date**: ${txn.datetime || "N/A"}\n` +
          `• 💰 **Amount**: ₹${amt}\n` +
          `• 🔄 **Payment Mode Change**:\n` +
          `   **${txn.payment_mode || "Cash"}** ➔ **${newMode}**\n\n` +
          `Would you like to save this payment mode change in SmartCare?`,
          [
            { label: "✅ Confirm & Change Mode", value: "CONFIRM_UPDATE", variant: "primary" },
            { label: "🔄 Choose Different Mode", value: "TXN_" + txn.id },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 4: CONFIRMATION
      if (currentStep === "CONFIRMATION") {
        if (cleanInput.startsWith("TXN_")) {
          setSession({ ...session, step: "SELECT_TRANSACTION" });
          handlePaymentModeStep(cleanInput, null);
          return;
        }

        if (cleanInput === "CONFIRM_UPDATE") {
          setIsTyping(true);
          let updateResult;
          try {
            updateResult = await updateTransactionPaymentMode({
              transactionId: currentData.selectedTxn.id,
              paymentMode: currentData.newPaymentMode,
            });
          } catch (updateErr) {
            console.error("updateTransactionPaymentMode error:", updateErr);
            updateResult = {
              success: false,
              message: updateErr?.message || "Communication error with server.",
            };
          }
          setIsTyping(false);

          if (updateResult && updateResult.success) {
            cancelFlow();
            pushBotMessage(
              `✅ **Payment Mode Updated Successfully!** 🎉\n\n` +
              `Transaction **#${currentData.selectedTxn.id}** for patient **${currentData.patientName}** has been updated to **${currentData.newPaymentMode}**.\n\n` +
              `• **Previous Mode**: ${currentData.selectedTxn.payment_mode || "Cash"}\n` +
              `• **New Mode**: **${currentData.newPaymentMode}**\n` +
              `• The update has been saved to **View Credit Account** and financial ledgers.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ **Failed to Update Payment Mode**: ${updateResult?.message || "Server error"}. Would you like to retry?`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_UPDATE", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
          return;
        }
      }
    },
    [session, pushBotMessage, cancelFlow, startPaymentModeFlow]
  );

  // 8. Add Patient Charge Step Handler
  const handleAddChargeStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Add charge cancelled.");
        return;
      }

      if (cleanInput === "START_OVER") {
        startAddChargeFlow();
        return;
      }

      // Helper: Advance to doctor selection
      const advanceToDoctor = async (patient) => {
        const pId = patient.id || patient.patientId || patient.patientid || patient.clientid;
        const pName = getPatientDisplayName(patient);
        const pUhid = patient.uhid || patient.clientid || patient.patient_barcode_no || pId;

        currentData.patient = { ...patient, id: pId, patientId: pId, name: pName, patientName: pName, uhid: pUhid };
        currentData.patientName = pName;
        currentData.uhid = pUhid;
        currentData.patientId = pId;

        setIsTyping(true);
        let doctors = [];
        try {
          doctors = await fetchDoctors(0);
        } catch (e) {
          console.error("fetchDoctors error:", e);
        }
        setIsTyping(false);

        currentData.doctors = doctors;
        const docOptions = doctors.map((d) => ({
          label: `👨‍⚕️ ${d.name}${d.specializationName ? ` (${d.specializationName})` : ""}`,
          value: `DOC_${d.id}`,
          doctor: d,
        }));
        if (!currentData.accessRules?.mandatoryDoctor) {
          docOptions.push({ label: "⏩ Hospital General (No Doctor)", value: "DOC_0" });
        }
        docOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_DOCTOR", data: currentData });
        pushBotMessage(
          `Patient: **${pName}** *(UHID: ${pUhid})*\n\n` +
          `**Step 2 of 5: Select Practitioner / Doctor** 👨‍⚕️ (${doctors.length} available)\n` +
          `Please select the doctor providing or ordering the service (or type name to search):`,
          docOptions
        );
      };

      // Helper: Advance to charge category selection
      const advanceToChargeType = async (practitioner) => {
        currentData.practitioner = practitioner;
        setIsTyping(true);
        let chargeTypes = [];
        try {
          chargeTypes = await fetchChargeTypes();
        } catch (e) {
          console.error("fetchChargeTypes error:", e);
        }
        setIsTyping(false);

        currentData.chargeTypes = chargeTypes;
        const typeOptions = chargeTypes.map((ct) => ({
          label: `🏷️ ${ct.name}`,
          value: `TYPE_${ct.id}`,
          chargeType: ct,
        }));
        typeOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_CHARGE_TYPE", data: currentData });
        pushBotMessage(
          `Doctor: **${practitioner?.name || "Hospital General"}**\n\n` +
          `**Step 3 of 5: Select Charge Category or Search** 🏷️ (${chargeTypes.length} categories)\n` +
          `Choose a category below, or type any charge name (e.g., 'Consultation', 'Dressing', 'ECG', 'Bed Charges'):`,
          typeOptions
        );
      };

      // Helper: Present charge search results
      const presentCharges = (charges, typeName = "") => {
        currentData.chargeList = charges;
        if (!charges || charges.length === 0) {
          pushBotMessage(
            `No charges found${typeName ? ` under **${typeName}**` : ""}. Please type another keyword (e.g. 'Consultation', 'Room', 'ECG', 'Lab'):`,
            [
              { label: "🔄 Select Category", value: "SELECT_TYPE_AGAIN" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        const chargeOptions = charges.map((c) => ({
          label: `🧾 ${c.name} • ₹${c.amount}`,
          value: `CHARGE_${c.id}`,
          charge: c,
        }));
        chargeOptions.push({ label: "🔄 Search Another Keyword", value: "SELECT_TYPE_AGAIN" });
        chargeOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_CHARGE_ITEM", data: currentData });
        pushBotMessage(
          `Found **${charges.length} charge(s)**${typeName ? ` in **${typeName}**` : ""}.\n\n` +
          `**Step 4 of 5: Select Charge Item** 🧾\n` +
          `Please choose the charge to add to the patient's bill:`,
          chargeOptions
        );
      };

      // Helper: Advance to quantity & price confirmation
      const advanceToQtyPrice = (charge) => {
        currentData.selectedCharge = charge;
        currentData.qty = 1;
        currentData.unitPrice = Number(charge.amount || 0);

        setSession({ ...session, step: "CONFIRM_QTY_PRICE", data: currentData });
        pushBotMessage(
          `Selected: **${charge.name}**\n` +
          `• **Rate / Unit Price**: ₹${charge.amount}\n` +
          `• **Charge Code**: ${charge.code || "N/A"}\n\n` +
          `**Step 5 of 5: Confirm Quantity & Price** 🔢\n` +
          `Choose quantity below or type a custom quantity / price:`,
          [
            { label: `✅ Qty: 1 • ₹${charge.amount}`, value: "QTY_1", variant: "primary" },
            { label: `🔢 Qty: 2 • ₹${charge.amount * 2}`, value: "QTY_2" },
            { label: `🔢 Qty: 3 • ₹${charge.amount * 3}`, value: "QTY_3" },
            { label: "✏️ Custom Qty / Price", value: "CUSTOM_QTY" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Step 1: PATIENT_SEARCH
      if (currentStep === "PATIENT_SEARCH") {
        if (!cleanInput) {
          pushBotMessage("Please enter a valid Patient Name, UHID:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients.length === 1) {
          await advanceToDoctor(patients[0]);
        } else if (patients.length > 1) {
          currentData.candidatePatients = patients;
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.clientid || p.patient_barcode_no || p.id || "";
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PATIENT_${p.id || p.clientid || p.patientId || p.primaryPatientId}`,
              patient: p,
            };
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patient found matching "**${cleanInput}**". Would you like to search again?`,
            [
              { label: "🔄 Search Again", value: "START_OVER" },
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 1.5: SELECT_PATIENT
      if (currentStep === "SELECT_PATIENT") {
        let chosen = selectedOption?.patient;
        if (!chosen && cleanInput.startsWith("PATIENT_")) {
          const pid = cleanInput.replace("PATIENT_", "");
          chosen = currentData.candidatePatients?.find(
            (p) => String(p.id || p.clientid || p.patientId) === String(pid)
          );
        }
        if (!chosen && currentData.candidatePatients && currentData.candidatePatients.length > 0) {
          chosen = currentData.candidatePatients.find(
            (p) =>
              getPatientDisplayName(p).toLowerCase().includes(cleanInput.toLowerCase()) ||
              (p.uhid && String(p.uhid).toLowerCase().includes(cleanInput.toLowerCase()))
          );
        }

        if (chosen) {
          await advanceToDoctor(chosen);
        } else {
          pushBotMessage("Please select a patient from the list:", [
            { label: "🔄 Search Again", value: "START_OVER" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 2: SELECT_DOCTOR
      if (currentStep === "SELECT_DOCTOR") {
        let doc = selectedOption?.doctor;
        if (cleanInput === "DOC_0") {
          // If mandatory doctor is enforced per ACCESSAUTHDATA (sclyte_addcharge_cmppractitionername)
          if (currentData.accessRules?.mandatoryDoctor) {
            pushBotMessage(
              "⚠️ **Doctor Selection Required**: As per hospital access configuration (`sclyte_addcharge_cmppractitionername`), selecting an attending doctor is mandatory for charges. Please select a doctor from the list:",
              [
                ...(currentData.doctors?.slice(0, 6).map((d) => ({
                  label: `👨‍⚕️ ${d.name}${d.specializationName ? ` (${d.specializationName})` : ""}`,
                  value: `DOC_${d.id}`,
                  doctor: d,
                })) || []),
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          doc = { id: 0, name: "Hospital General", specializationId: 0 };
        } else if (!doc && cleanInput.startsWith("DOC_")) {
          const docId = cleanInput.replace("DOC_", "");
          doc = currentData.doctors?.find((d) => String(d.id) === String(docId));
        } else if (!doc && currentData.doctors) {
          doc = currentData.doctors.find((d) =>
            d.name.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }

        if (!doc) {
          if (currentData.accessRules?.mandatoryDoctor) {
            pushBotMessage(
              "⚠️ **Doctor Selection Required**: Please select a valid doctor from the list or type a matching doctor name:",
              [
                ...(currentData.doctors?.map((d) => ({
                  label: `👨‍⚕️ ${d.name}${d.specializationName ? ` (${d.specializationName})` : ""}`,
                  value: `DOC_${d.id}`,
                  doctor: d,
                })) || []),
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          doc = { id: 0, name: "Hospital General", specializationId: 0 };
        }

        await advanceToChargeType(doc);
        return;
      }

      // Step 3: SELECT_CHARGE_TYPE
      if (currentStep === "SELECT_CHARGE_TYPE") {
        if (cleanInput === "SELECT_TYPE_AGAIN") {
          await advanceToChargeType(currentData.practitioner);
          return;
        }

        let typeId = null;
        let typeName = "";

        if (selectedOption?.chargeType) {
          typeId = selectedOption.chargeType.id;
          typeName = selectedOption.chargeType.name;
        } else if (cleanInput.startsWith("TYPE_")) {
          const tid = cleanInput.replace("TYPE_", "");
          const matched = currentData.chargeTypes?.find((ct) => String(ct.id) === String(tid));
          if (matched) {
            typeId = matched.id;
            typeName = matched.name;
          }
        } else {
          typeName = cleanInput;
        }

        currentData.chargeCategoryId = typeId;
        currentData.chargeCategoryName = typeName;

        setIsTyping(true);
        let charges = [];
        try {
          charges = await searchChargeNames({
            chargeTypeId: typeId,
            searchKey: typeId ? "" : cleanInput,
            thirdPartyId: currentData.patient?.thirdPartyId || 0,
            campId: currentData.patient?.campId || 0,
          });
        } catch (e) {
          console.error("searchChargeNames error:", e);
        }
        setIsTyping(false);

        presentCharges(charges, typeName);
        return;
      }

      // Step 4: SELECT_CHARGE_ITEM
      if (currentStep === "SELECT_CHARGE_ITEM") {
        if (cleanInput === "SELECT_TYPE_AGAIN") {
          await advanceToChargeType(currentData.practitioner);
          return;
        }

        let selected = selectedOption?.charge;
        if (!selected && cleanInput.startsWith("CHARGE_")) {
          const cid = cleanInput.replace("CHARGE_", "");
          selected = currentData.chargeList?.find((c) => String(c.id) === String(cid));
        } else if (!selected && currentData.chargeList) {
          selected = currentData.chargeList.find((c) =>
            c.name.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }

        if (selected) {
          advanceToQtyPrice(selected);
        } else {
          setIsTyping(true);
          let charges = [];
          try {
            charges = await searchChargeNames({
              chargeTypeId: currentData.chargeCategoryId || null,
              searchKey: cleanInput,
              thirdPartyId: currentData.patient?.thirdPartyId || 0,
            });
          } catch (e) {
            console.error("searchChargeNames error:", e);
          }
          setIsTyping(false);
          presentCharges(charges, cleanInput);
        }
        return;
      }

      // Step 5: CONFIRM_QTY_PRICE
      if (currentStep === "CONFIRM_QTY_PRICE") {
        let qty = 1;
        let unitPrice = Number(currentData.selectedCharge?.amount || 0);

        if (cleanInput === "QTY_1") {
          qty = 1;
        } else if (cleanInput === "QTY_2") {
          qty = 2;
        } else if (cleanInput === "QTY_3") {
          qty = 3;
        } else if (cleanInput === "CUSTOM_QTY") {
          pushBotMessage("Please enter the Quantity and/or Price (e.g., '2' or 'Qty: 2 Price: 500'):", [
            { label: "✅ Standard Qty: 1", value: "QTY_1" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        } else {
          const numMatches = cleanInput.match(/\d+(\.\d+)?/g);
          if (numMatches && numMatches.length > 0) {
            qty = Number(numMatches[0]) || 1;
            if (numMatches.length > 1) {
              unitPrice = Number(numMatches[1]);
            }
          }
        }

        const totalAmount = qty * unitPrice;

        // Zero Amount Validation per ACCESSAUTHDATA (disable_zeroamt)
        if (!currentData.accessRules?.disableZeroAmount && totalAmount <= 0) {
          pushBotMessage(
            "⚠️ **Zero Amount Not Allowed**: As per hospital billing policy (`disable_zeroamt`), cannot add charges with zero amount. Please select a valid charge or enter a valid price.",
            [
              { label: "🔄 Select Another Charge", value: "SELECT_TYPE_AGAIN" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        currentData.qty = qty;
        currentData.unitPrice = unitPrice;
        currentData.totalAmount = totalAmount;

        setSession({ ...session, step: "CONFIRMATION", data: currentData });

        pushBotMessage(
          `📋 **New Charge Summary *(Add Charges — Patient Billing)*:**\n\n` +
          `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid || "N/A"})*\n` +
          `• 👨‍⚕️ **Doctor**: ${currentData.practitioner?.name || "Hospital General"}\n` +
          `• 🏷️ **Charge Category**: ${currentData.chargeCategoryName || "General"}\n` +
          `• 🧾 **Charge Item**: **${currentData.selectedCharge.name}**\n` +
          `• 🔢 **Quantity**: ${qty}\n` +
          `• 💵 **Unit Price**: ₹${unitPrice}\n` +
          `• 💰 **Total Payable**: **₹${totalAmount}**\n\n` +
          `Would you like to post this charge to the patient's billing ledger in SmartCare?`,
          [
            { label: "✅ Confirm & Post Charge", value: "CONFIRM_POST", variant: "primary" },
            { label: "🔄 Change Charge Item", value: "SELECT_TYPE_AGAIN" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 6: CONFIRMATION
      if (currentStep === "CONFIRMATION") {
        if (cleanInput === "SELECT_TYPE_AGAIN") {
          await advanceToChargeType(currentData.practitioner);
          return;
        }

        if (cleanInput === "CONFIRM_POST") {
          setIsTyping(true);
          let result;
          try {
            result = await createPatientCharge({
              patient: currentData.patient,
              chargeItem: {
                ...currentData.selectedCharge,
                chargeTypeName: currentData.chargeCategoryName || "General",
              },
              practitioner: currentData.practitioner,
              qty: currentData.qty,
              unitPrice: currentData.unitPrice,
              ipdId: currentData.patient?.admissionId || 0,
            });
          } catch (err) {
            console.error("createPatientCharge error:", err);
            result = { success: false, message: err?.message || "Communication error with server." };
          }
          setIsTyping(false);

          if (result && result.success) {
            cancelFlow();
            pushBotMessage(
              `✅ **Charge Added Successfully!** 🎉\n\n` +
              `**${currentData.selectedCharge.name}** (₹${currentData.totalAmount}) has been added to **${currentData.patientName}**'s billing account.\n\n` +
              `• **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid})*\n` +
              `• **Item**: ${currentData.selectedCharge.name}\n` +
              `• **Total Amount**: **₹${currentData.totalAmount}** (Qty: ${currentData.qty} × ₹${currentData.unitPrice})\n` +
              `• **Consultant**: ${currentData.practitioner?.name || "General"}\n` +
              `• The transaction is recorded in **Add Charges & View Account**.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ **Failed to Post Charge**: ${result?.message || "Server error"}. Would you like to retry?`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_POST", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
          return;
        }
      }
    },
    [session, pushBotMessage, cancelFlow, startAddChargeFlow]
  );

  // 7. Book OT Step Handler
  const handleBookOtStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("OT Booking cancelled.");
        return;
      }

      if (cleanInput === "START_OVER") {
        startBookOtFlow();
        return;
      }

      // Helper: Advance to Room Selection
      const advanceToRoom = async (patient) => {
        const pId = patient.id || patient.patientId || patient.patientid || patient.clientid;
        const pName = getPatientDisplayName(patient);
        const pUhid = patient.uhid || patient.clientid || patient.patient_barcode_no || pId;

        currentData.patient = { ...patient, id: pId, patientId: pId, name: pName, uhid: pUhid };
        currentData.patientName = pName;
        currentData.uhid = pUhid;
        currentData.patientId = pId;

        setIsTyping(true);
        let rooms = [];
        try {
          rooms = await fetchOtRooms();
        } catch (e) {
          console.error("fetchOtRooms error:", e);
        }
        setIsTyping(false);

        currentData.otRooms = rooms;
        const roomOptions = rooms.slice(0, 6).map((r) => ({
          label: `🚪 ${r.otRoomName}`,
          value: `ROOM_${r.id}`,
          room: r,
        }));
        if (roomOptions.length === 0) {
          roomOptions.push({ label: "🚪 OT Room 1 (Default)", value: "ROOM_1", room: { id: 1, otRoomName: "OT Room 1" } });
        }
        roomOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_ROOM", data: currentData });
        pushBotMessage(
          `Patient: **${pName}** *(UHID: ${pUhid})*\n\n` +
          `**Step 2 of 7: Select Operation Theatre (OT Room)** 🚪\n` +
          `Please select the OT room to reserve:`,
          roomOptions
        );
      };

      // Helper: Advance to Category Selection
      const advanceToCategory = (room) => {
        currentData.selectedRoom = room;
        setSession({ ...session, step: "SELECT_CATEGORY", data: currentData });
        pushBotMessage(
          `OT Room: **${room.otRoomName}**\n\n` +
          `**Step 3 of 7: Select OT Category** 📋\n` +
          `Please select booking category:`,
          [
            { label: "📅 Planned Surgery", value: "CAT_planned", variant: "primary" },
            { label: "🚨 Emergency / Unplanned", value: "CAT_unPlanned" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Advance to Procedure Selection
      const advanceToProcedure = async (category) => {
        currentData.otCategory = category;
        setIsTyping(true);
        let procedures = [];
        try {
          procedures = await fetchOtProcedures(0);
        } catch (e) {
          console.error("fetchOtProcedures error:", e);
        }
        setIsTyping(false);

        currentData.procedures = procedures;
        const procOptions = procedures.map((p) => ({
          label: `🩺 ${p.procedureName}`,
          value: `PROC_${p.procedureId}`,
          procedure: p,
        }));
        procOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_PROCEDURE", data: currentData });
        pushBotMessage(
          `Category: **${category === "planned" ? "Planned" : "Emergency / Unplanned"}**\n\n` +
          `**Step 4 of 7: Select Surgical Procedure** 🩺 (${procedures.length} available)\n` +
          `Use the search box below or type a procedure name to filter:`,
          procOptions
        );
      };

      // Helper: Advance to Surgeon Selection
      const advanceToSurgeon = async (proc) => {
        currentData.selectedProcedure = proc;
        setIsTyping(true);
        let surgeons = [];
        try {
          surgeons = await fetchOtSurgeons();
        } catch (e) {
          console.error("fetchOtSurgeons error:", e);
        }
        setIsTyping(false);

        currentData.surgeons = surgeons;
        const surgeonOptions = surgeons.map((s) => ({
          label: `👨‍⚕️ ${s.surgeonName}`,
          value: `SURGEON_${s.surgeonId}`,
          surgeon: s,
        }));
        surgeonOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_SURGEON", data: currentData });
        pushBotMessage(
          `Procedure: **${proc.procedureName}**\n\n` +
          `**Step 5 of 10: Select Lead Surgeon** 👨‍⚕️ (${surgeons.length} available)\n` +
          `Select the primary operating surgeon (or type name to search):`,
          surgeonOptions
        );
      };

      // Helper: Advance to Anesthesiologist Selection
      const advanceToAnesthesia = async (surgeon) => {
        currentData.selectedSurgeon = surgeon;
        currentData.leadSurgeonEntry = {
          assistingSurgeonId: 0,
          assistingSurgeonName: null,
          id: 0,
          otId: 0,
          practitionerName: null,
          surgeonId: surgeon.surgeonId,
          surgeonName: surgeon.surgeonName,
        };
        currentData.assistingSurgeonList = [currentData.leadSurgeonEntry];

        setIsTyping(true);
        let anesthesiologists = [];
        try {
          anesthesiologists = await fetchOtAnesthesiologists();
        } catch (e) {
          console.error("fetchOtAnesthesiologists error:", e);
        }
        setIsTyping(false);

        currentData.anesthesiologists = anesthesiologists;
        const formatDoc = (n) => {
          const s = String(n || "").trim();
          return /^dr\.?\s/i.test(s) ? s : `Dr. ${s}`;
        };
        const anesOptions = anesthesiologists.map((a) => ({
          label: `💉 ${formatDoc(a.practitionerName)}`,
          value: `ANES_${a.id}`,
          anesthesia: a,
        }));
        anesOptions.push({
          label: "⏩ General / Clinic Anesthesia (None)",
          value: "ANES_0",
          anesthesia: { id: 0, practitionerName: "General" },
        });
        anesOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_ANESTHESIA", data: currentData });
        pushBotMessage(
          `Lead Surgeon: **${surgeon.surgeonName}**\n\n` +
          `**Step 6 of 10: Select Anesthesiologist** 💉\n` +
          `Choose the anesthesiologist doctor (or type name to search):`,
          anesOptions
        );
      };

      // Helper: Advance to Assisting Surgeon Selection
      const advanceToAssistingSurgeon = async (anesthesia) => {
        currentData.selectedAnesthesia = anesthesia;
        currentData.anesthesiaId = anesthesia?.id || 0;

        setIsTyping(true);
        let assistingSurgeons = [];
        try {
          assistingSurgeons = await fetchOtAssistingSurgeons();
        } catch (e) {
          console.error("fetchOtAssistingSurgeons error:", e);
        }
        setIsTyping(false);

        currentData.assistingSurgeons = assistingSurgeons;
        const assistOptions = assistingSurgeons.map((a) => ({
          label: `👨‍⚕️ ${a.assistingSurgeonName}`,
          value: `ASSIST_${a.assistingSurgeonId}`,
          assistingSurgeon: a,
        }));
        assistOptions.push({
          label: "⏭️ Skip / No Assisting Surgeon",
          value: "SKIP_ASSISTING",
          variant: "secondary",
        });
        assistOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_ASSISTING_SURGEON", data: currentData });
        pushBotMessage(
          `Anesthesiologist: **${anesthesia?.practitionerName || "General"}**\n\n` +
          `**Step 7 of 10: Select Assisting Surgeon** 👨‍⚕️ *(Optional)*\n` +
          `Choose an assisting surgeon (or click Skip):`,
          assistOptions
        );
      };

      // Helper: Advance to OT Date Selection (Step 8)
      const advanceToOtDate = () => {
        const formatDMY = (iso) => (iso ? iso.split("-").reverse().join("-") : "");
        const getOffsetIso = (days) => {
          const d = new Date();
          d.setDate(d.getDate() + days);
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, "0");
          const dd = String(d.getDate()).padStart(2, "0");
          return `${yyyy}-${mm}-${dd}`;
        };
        const d0 = getOffsetIso(0);
        const d1 = getOffsetIso(1);
        const d2 = getOffsetIso(2);

        setSession({ ...session, step: "SELECT_OT_DATE", data: currentData });
        pushBotMessage(
          `Assisting Surgeon: **${currentData.assistingSurgeonName || "None"}**\n\n` +
          `**Step 8 of 10: Select OT Date** 📅\n` +
          `Choose an OT date below, or type a custom date (**DD-MM-YYYY**):`,
          [
            { label: `📅 Today (${formatDMY(d0)})`, value: `OTDATE_${d0}`, variant: "primary" },
            { label: `📅 Tomorrow (${formatDMY(d1)})`, value: `OTDATE_${d1}` },
            { label: `📅 ${formatDMY(d2)}`, value: `OTDATE_${d2}` },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Advance to OT Start Time Selection (Step 9)
      const advanceToStartTime = async (otDateIso) => {
        currentData.otDate = otDateIso;
        const formatDMY = (iso) => (iso ? iso.split("-").reverse().join("-") : "");

        setIsTyping(true);
        let rawSlots = [];
        try {
          rawSlots = await fetchOtAvailableSlots(otDateIso, currentData.selectedRoom?.id);
        } catch (e) {
          console.error("fetchOtAvailableSlots error:", e);
        }
        setIsTyping(false);

        const todayIso = getTodayDate();
        const now = new Date();
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        const toMinutes = (tStr) => {
          const p = String(tStr || "").trim().split(":");
          const h = parseInt(p[0], 10);
          const m = parseInt(p[1], 10);
          return isNaN(h) || isNaN(m) ? -1 : h * 60 + m;
        };

        let slotTimes = (Array.isArray(rawSlots) ? rawSlots : [])
          .map((s) => String(s.time || s || "").trim())
          .filter(Boolean);

        if (otDateIso === todayIso && slotTimes.length > 0) {
          slotTimes = slotTimes.filter((t) => toMinutes(t) >= currentMinutes);
        }

        const timeOptions = slotTimes.map((t) => ({
          label: `⏰ ${t}`,
          value: `STARTTIME_${t}`,
        }));

        if (timeOptions.length === 0) {
          const fallbackTimes = ["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"];
          fallbackTimes.forEach((t) => {
            if (otDateIso !== todayIso || toMinutes(t) >= currentMinutes) {
              timeOptions.push({ label: `⏰ ${t}`, value: `STARTTIME_${t}` });
            }
          });
        }
        timeOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_START_TIME", data: currentData });
        pushBotMessage(
          `OT Date: **${formatDMY(otDateIso)}**\n\n` +
          `**Step 9 of 10: Select OT Start Time** ⏰\n` +
          `Choose a start time below (or type custom time like *14:30*):`,
          timeOptions
        );
      };

      // Helper: Advance to OT Duration Selection (Step 9b)
      const advanceToDuration = (startTimeStr) => {
        currentData.startTime = startTimeStr;
        setSession({ ...session, step: "SELECT_DURATION", data: currentData });
        pushBotMessage(
          `Start Time: **${startTimeStr}**\n\n` +
          `Please select the **OT Duration** (or type duration in minutes, e.g. *45*):`,
          [
            { label: "⏱️ 30 mins", value: "DUR_30" },
            { label: "⏱️ 45 mins", value: "DUR_45" },
            { label: "⏱️ 60 mins (1 hr)", value: "DUR_60", variant: "primary" },
            { label: "⏱️ 90 mins (1.5 hrs)", value: "DUR_90" },
            { label: "⏱️ 120 mins (2 hrs)", value: "DUR_120" },
            { label: "⏱️ 180 mins (3 hrs)", value: "DUR_180" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Advance to OT Notes (Step 10)
      const advanceToOtNotes = () => {
        setSession({ ...session, step: "ENTER_OT_NOTES", data: currentData });
        pushBotMessage(
          `Slot Verified: **${currentData.startTime} - ${currentData.endTime}** (${currentData.otDuration} mins) ✓\n\n` +
          `**Step 10 of 10: OT Notes / Remarks** 📝 *(Optional)*\n` +
          `Please type any **OT Notes** (or click Skip):`,
          [
            { label: "⏭️ Skip Notes", value: "SKIP_NOTES", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Present Confirmation Summary
      const presentConfirmation = () => {
        const formatDMY = (iso) => (iso ? iso.split("-").reverse().join("-") : "");
        setSession({ ...session, step: "CONFIRM_BOOKING", data: currentData });
        pushBotMessage(
          `🏥 **Operation Theatre Booking Summary (SAVEOTRECORD)**:\n\n` +
          `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid})*\n` +
          `• 🚪 **OT Room**: ${currentData.selectedRoom.otRoomName}\n` +
          `• 📋 **Category**: ${currentData.otCategory === "planned" ? "Planned Surgery" : "Emergency / Unplanned"}\n` +
          `• 🩺 **Procedure**: ${currentData.selectedProcedure.procedureName}\n` +
          `• 👨‍⚕️ **Lead Surgeon**: ${currentData.selectedSurgeon.surgeonName}\n` +
          `• 💉 **Anesthesiologist**: ${currentData.selectedAnesthesia?.practitionerName || "None (0)"}\n` +
          `• 👨‍⚕️ **Assisting Surgeon**: ${currentData.assistingSurgeonName || "None"}\n` +
          `• 📅 **OT Date**: ${formatDMY(currentData.otDate)}\n` +
          `• ⏰ **Time Slot**: ${currentData.startTime} - ${currentData.endTime} (${currentData.otDuration} min)\n` +
          `• 📝 **Notes**: ${currentData.otNotes || "None"}\n` +
          `• 🏢 **Branch ID**: ${localStorage.getItem("branch_id") || "1"}\n\n` +
          `Would you like to confirm and book this Operation Theatre slot?`,
          [
            { label: "🏥 Confirm & Book OT", value: "CONFIRM_SAVE_OT", variant: "primary" },
            { label: "🔄 Start Over", value: "START_OVER" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Step 1: PATIENT_SEARCH
      if (currentStep === "PATIENT_SEARCH") {
        if (!cleanInput) {
          pushBotMessage("Please enter a valid Patient Name, UHID:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients.length === 1) {
          await advanceToRoom(patients[0]);
        } else if (patients.length > 1) {
          currentData.candidatePatients = patients;
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.clientid || p.patient_barcode_no || p.id || "";
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PAT_${p.id || p.clientid}`,
              patient: p,
            };
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT_FROM_LIST", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient for OT booking:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patients found matching "**${cleanInput}**". Please check the spelling or try searching by UHID or mobile number:`,
            [
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 1b: SELECT_PATIENT_FROM_LIST
      if (currentStep === "SELECT_PATIENT_FROM_LIST") {
        let chosen = selectedOption?.patient;
        if (!chosen && cleanInput.startsWith("PAT_")) {
          const id = cleanInput.replace("PAT_", "");
          chosen = currentData.candidatePatients?.find(
            (p) => String(p.id) === id || String(p.clientid) === id
          );
        }
        if (!chosen && cleanInput) {
          chosen = currentData.candidatePatients?.find(
            (p) =>
              getPatientDisplayName(p).toLowerCase().includes(cleanInput.toLowerCase()) ||
              String(p.uhid || p.clientid).includes(cleanInput)
          );
        }
        if (chosen) {
          await advanceToRoom(chosen);
        } else {
          pushBotMessage("Please select one of the matching patients above or type 'cancel':", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 2: SELECT_ROOM
      if (currentStep === "SELECT_ROOM") {
        let chosenRoom = selectedOption?.room;
        if (!chosenRoom && cleanInput.startsWith("ROOM_")) {
          const id = cleanInput.replace("ROOM_", "");
          chosenRoom = currentData.otRooms?.find((r) => String(r.id) === id);
        }
        if (!chosenRoom && cleanInput) {
          chosenRoom = currentData.otRooms?.find((r) =>
            r.otRoomName?.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }
        if (!chosenRoom && currentData.otRooms && currentData.otRooms.length > 0) {
          chosenRoom = currentData.otRooms[0];
        }
        if (chosenRoom) {
          advanceToCategory(chosenRoom);
        } else {
          pushBotMessage("Please select a valid OT Room from the list:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 3: SELECT_CATEGORY
      if (currentStep === "SELECT_CATEGORY") {
        let category = "planned";
        if (cleanInput.includes("unPlanned") || cleanInput.toLowerCase().includes("emergency")) {
          category = "unPlanned";
        }
        await advanceToProcedure(category);
        return;
      }

      // Step 4: SELECT_PROCEDURE
      if (currentStep === "SELECT_PROCEDURE") {
        if (cleanInput === "SHOW_ALL_PROCEDURES") {
          const allOpts = (currentData.procedures || []).map((p) => ({
            label: `🩺 ${p.procedureName}`,
            value: `PROC_${p.procedureId}`,
            procedure: p,
          }));
          allOpts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
          pushBotMessage(
            `**All Surgical Procedures** (${(currentData.procedures || []).length}):`,
            allOpts
          );
          return;
        }

        let chosenProc = selectedOption?.procedure;
        if (!chosenProc && cleanInput.startsWith("PROC_")) {
          const id = cleanInput.replace("PROC_", "");
          chosenProc = currentData.procedures?.find((p) => String(p.procedureId) === id);
        }
        if (!chosenProc && cleanInput) {
          const q = cleanInput.toLowerCase();
          // Exact match first
          chosenProc = currentData.procedures?.find(
            (p) => p.procedureName?.trim().toLowerCase() === q
          );
          if (!chosenProc) {
            const filtered = (currentData.procedures || []).filter((p) =>
              p.procedureName?.toLowerCase().includes(q)
            );
            if (filtered.length === 1) {
              chosenProc = filtered[0];
            } else if (filtered.length > 1) {
              const opts = filtered.map((p) => ({
                label: `🩺 ${p.procedureName}`,
                value: `PROC_${p.procedureId}`,
                procedure: p,
              }));
              opts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
              pushBotMessage(`Found **${filtered.length} procedures** matching "${cleanInput}". Please select:`, opts);
              return;
            } else {
              pushBotMessage(`No surgical procedure found matching "**${cleanInput}**". Please try another search or view all:`, [
                { label: "📋 Show All Procedures", value: "SHOW_ALL_PROCEDURES", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]);
              return;
            }
          }
        }
        if (chosenProc) {
          await advanceToSurgeon(chosenProc);
        } else {
          pushBotMessage("Please select a surgical procedure from the list or type a name to search:", [
            { label: "📋 Show All Procedures", value: "SHOW_ALL_PROCEDURES", variant: "primary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 5: SELECT_SURGEON
      if (currentStep === "SELECT_SURGEON") {
        let chosenSurgeon = selectedOption?.surgeon;
        if (!chosenSurgeon && cleanInput.startsWith("SURGEON_")) {
          const id = cleanInput.replace("SURGEON_", "");
          chosenSurgeon = currentData.surgeons?.find((s) => String(s.surgeonId) === id);
        }
        if (!chosenSurgeon && cleanInput) {
          const q = cleanInput.toLowerCase();
          chosenSurgeon = currentData.surgeons?.find(
            (s) => s.surgeonName?.trim().toLowerCase() === q
          );
          if (!chosenSurgeon) {
            const matched = (currentData.surgeons || []).filter((s) =>
              s.surgeonName?.toLowerCase().includes(q)
            );
            if (matched.length === 1) {
              chosenSurgeon = matched[0];
            } else if (matched.length > 1) {
              const opts = matched.map((s) => ({
                label: `👨‍⚕️ ${s.surgeonName}`,
                value: `SURGEON_${s.surgeonId}`,
                surgeon: s,
              }));
              opts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
              pushBotMessage(`Found **${matched.length} surgeons** matching "${cleanInput}". Please select:`, opts);
              return;
            }
          }
        }
        if (chosenSurgeon) {
          await advanceToAnesthesia(chosenSurgeon);
        } else {
          pushBotMessage("Please select a Lead Surgeon from the list or type a valid name:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 6: SELECT_ANESTHESIA
      if (currentStep === "SELECT_ANESTHESIA") {
        let chosenAnes = selectedOption?.anesthesia;
        if (!chosenAnes && cleanInput === "ANES_0") {
          chosenAnes = { id: 0, practitionerName: "General" };
        }
        if (!chosenAnes && cleanInput.startsWith("ANES_")) {
          const id = cleanInput.replace("ANES_", "");
          chosenAnes = currentData.anesthesiologists?.find((a) => String(a.id) === id);
        }
        if (!chosenAnes && cleanInput) {
          const q = cleanInput.toLowerCase();
          const matched = (currentData.anesthesiologists || []).filter((a) =>
            a.practitionerName?.toLowerCase().includes(q)
          );
          if (matched.length === 1) {
            chosenAnes = matched[0];
          } else if (matched.length > 1) {
            const formatDoc = (n) => {
              const s = String(n || "").trim();
              return /^dr\.?\s/i.test(s) ? s : `Dr. ${s}`;
            };
            const opts = matched.map((a) => ({
              label: `💉 ${formatDoc(a.practitionerName)}`,
              value: `ANES_${a.id}`,
              anesthesia: a,
            }));
            opts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
            pushBotMessage(`Found **${matched.length} anesthesiologists** matching "${cleanInput}". Please select:`, opts);
            return;
          }
        }
        if (!chosenAnes) {
          chosenAnes = { id: 0, practitionerName: "General" };
        }
        await advanceToAssistingSurgeon(chosenAnes);
        return;
      }

      // Step 7: SELECT_ASSISTING_SURGEON
      if (currentStep === "SELECT_ASSISTING_SURGEON") {
        if (cleanInput === "SKIP_ASSISTING" || cleanInput.toLowerCase() === "skip") {
          currentData.assistingSurgeonName = "None";
          currentData.assistingSurgeonList = currentData.leadSurgeonEntry
            ? [currentData.leadSurgeonEntry]
            : [];
          advanceToOtDate();
          return;
        }

        let chosenAssist = selectedOption?.assistingSurgeon;
        if (!chosenAssist && cleanInput.startsWith("ASSIST_")) {
          const id = cleanInput.replace("ASSIST_", "");
          chosenAssist = currentData.assistingSurgeons?.find(
            (a) => String(a.assistingSurgeonId) === id
          );
        }
        if (!chosenAssist && cleanInput) {
          const q = cleanInput.toLowerCase();
          const matched = (currentData.assistingSurgeons || []).filter((a) =>
            a.assistingSurgeonName?.toLowerCase().includes(q)
          );
          if (matched.length === 1) {
            chosenAssist = matched[0];
          } else if (matched.length > 1) {
            const opts = matched.map((a) => ({
              label: `👨‍⚕️ ${a.assistingSurgeonName}`,
              value: `ASSIST_${a.assistingSurgeonId}`,
              assistingSurgeon: a,
            }));
            opts.push({ label: "⏭️ Skip / No Assisting Surgeon", value: "SKIP_ASSISTING", variant: "secondary" });
            opts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
            pushBotMessage(`Found **${matched.length} assisting surgeons** matching "${cleanInput}". Please select:`, opts);
            return;
          }
        }

        if (chosenAssist) {
          currentData.assistingSurgeonName = chosenAssist.assistingSurgeonName;
          const assistEntry = {
            assistingSurgeonId: chosenAssist.assistingSurgeonId,
            assistingSurgeonName: chosenAssist.assistingSurgeonName,
            id: 0,
            otId: 0,
            practitionerName: null,
            surgeonId: 0,
            surgeonName: null,
          };
          currentData.assistingSurgeonList = currentData.leadSurgeonEntry
            ? [assistEntry, currentData.leadSurgeonEntry]
            : [assistEntry];
          advanceToOtDate();
        } else {
          pushBotMessage("Please select an Assisting Surgeon from the list or click **Skip**:", [
            { label: "⏭️ Skip / No Assisting Surgeon", value: "SKIP_ASSISTING", variant: "secondary" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 8: SELECT_OT_DATE
      if (currentStep === "SELECT_OT_DATE") {
        let otDateIso = "";
        if (cleanInput.startsWith("OTDATE_")) {
          otDateIso = cleanInput.replace("OTDATE_", "");
        } else {
          const parts = cleanInput.trim().split(/[-/.]/);
          if (parts.length === 3) {
            if (parts[0].length === 4) {
              otDateIso = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
            } else if (parts[2].length === 4) {
              otDateIso = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
            }
          }
        }

        const todayIso = getTodayDate();
        if (!otDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(otDateIso)) {
          pushBotMessage("⚠️ Please select an OT Date button or enter a valid date in **DD-MM-YYYY** format (e.g. *02-12-2026*):", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }
        if (otDateIso < todayIso) {
          pushBotMessage("⚠️ OT Date cannot be in the past. Please choose today or a future date (**DD-MM-YYYY**):", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        await advanceToStartTime(otDateIso);
        return;
      }

      // Step 9: SELECT_START_TIME
      if (currentStep === "SELECT_START_TIME") {
        let chosenTime = "";
        if (cleanInput.startsWith("STARTTIME_")) {
          chosenTime = cleanInput.replace("STARTTIME_", "").trim();
        } else {
          const m = cleanInput.match(/(\d{1,2}):(\d{2})/);
          if (m) {
            const hh = Number(m[1]);
            const mm = Number(m[2]);
            if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
              chosenTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
            }
          }
        }

        if (!chosenTime) {
          pushBotMessage("⚠️ Please select a Start Time slot or enter time in **HH:MM** format (e.g. *14:30*):", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        advanceToDuration(chosenTime);
        return;
      }

      // Step 9b: SELECT_DURATION
      if (currentStep === "SELECT_DURATION") {
        let dur = 0;
        if (cleanInput.startsWith("DUR_")) {
          dur = parseInt(cleanInput.replace("DUR_", ""), 10);
        } else {
          const parsed = parseInt(cleanInput.replace(/\D/g, ""), 10);
          if (!isNaN(parsed) && parsed > 0 && parsed <= 720) {
            dur = parsed;
          }
        }

        if (!dur || dur <= 0) {
          pushBotMessage("⚠️ Please select a Duration or enter minutes (e.g. *60*):", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        const calculatedEnd = calculateOtEndTime(currentData.startTime, dur);
        setIsTyping(true);
        const isAvailable = await checkOtSlotAvailability({
          startTime: currentData.startTime,
          endTime: calculatedEnd,
          otDuration: dur,
          otDate: currentData.otDate,
          otRoomId: currentData.selectedRoom?.id,
        });
        setIsTyping(false);

        if (!isAvailable) {
          pushBotMessage(
            `⚠️ **OT Slot Conflict!**\n\n` +
            `**${currentData.selectedRoom?.otRoomName || "Selected OT Room"}** is already booked from **${currentData.startTime} to ${calculatedEnd}** on **${currentData.otDate.split("-").reverse().join("-")}**.\n\n` +
            `Please choose another Start Time or Duration:`,
            [
              { label: "⏰ Change Start Time", value: "CHANGE_OT_START_TIME", variant: "primary" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        currentData.otDuration = dur;
        currentData.durationMinute = dur;
        currentData.endTime = calculatedEnd;
        advanceToOtNotes();
        return;
      }

      // Step 10: ENTER_OT_NOTES
      if (currentStep === "ENTER_OT_NOTES") {
        if (cleanInput === "SKIP_NOTES" || cleanInput.toLowerCase() === "skip") {
          currentData.otNotes = "";
        } else {
          currentData.otNotes = cleanInput;
        }
        presentConfirmation();
        return;
      }

      // Step 11: CONFIRM_BOOKING
      if (currentStep === "CONFIRM_BOOKING") {
        if (cleanInput === "CHANGE_OT_START_TIME") {
          await advanceToStartTime(currentData.otDate || getTodayDate());
          return;
        }
        if (cleanInput === "CONFIRM_SAVE_OT" || cleanInput.toLowerCase().includes("confirm")) {
          setIsTyping(true);
          const bookingPayload = {
            patientId: currentData.patientId,
            otCategory: currentData.otCategory || "planned",
            procedureId: currentData.selectedProcedure?.procedureId,
            procedureName: currentData.selectedProcedure?.procedureName,
            ipdNo: currentData.patient?.admissionid || 0,
            startTime: currentData.startTime,
            endTime: currentData.endTime,
            otDuration: currentData.otDuration,
            otDate: currentData.otDate,
            otRoomId: currentData.selectedRoom?.id,
            anesthesiaId: currentData.selectedAnesthesia?.id || 0,
            assistingSurgeonList: currentData.assistingSurgeonList || [],
            otNotes: currentData.otNotes || "",
            departmentId: currentData.departmentId || 0,
            otTokenNo: currentData.otTokenNo || "",
          };

          const result = await bookOtSchedule(bookingPayload);
          setIsTyping(false);

          if (result && result.success) {
            const displayDate = currentData.otDate ? currentData.otDate.split("-").reverse().join("-") : "";
            setSession(initialSession);
            pushBotMessage(
              `🎉 **Operation Theatre (OT) Booked Successfully!**\n\n` +
              `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid})*\n` +
              `• 🚪 **OT Room**: ${currentData.selectedRoom.otRoomName}\n` +
              `• 🩺 **Procedure**: ${currentData.selectedProcedure.procedureName}\n` +
              `• 👨‍⚕️ **Lead Surgeon**: ${currentData.selectedSurgeon.surgeonName}\n` +
              `• 💉 **Anesthesiologist**: ${currentData.selectedAnesthesia?.practitionerName || "General"}\n` +
              `• 👨‍⚕️ **Assisting Surgeon**: ${currentData.assistingSurgeonName || "None"}\n` +
              `• 📅 **Date & Time**: ${displayDate} at ${currentData.startTime} - ${currentData.endTime}\n` +
              `• 📝 **Notes**: ${currentData.otNotes || "None"}\n` +
              `• 📋 **Booking Type**: OT (Status: Booked)\n\n` +
              `The OT schedule has been registered in SmartCare IPD Operation Theatre dashboard.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ **Failed to Book OT**: ${result?.message || "Server error while saving OT record"}. Would you like to try again?`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_SAVE_OT", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
          return;
        }
      }
    },
    [session, pushBotMessage, cancelFlow, startBookOtFlow]
  );

  // 8. Book Panchkarma Step Handler
  const handleBookPanchkarmaStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Panchkarma booking cancelled.");
        return;
      }

      if (cleanInput === "START_OVER") {
        startBookPanchkarmaFlow();
        return;
      }

      // Helper: Advance to Room Selection
      const advanceToRoom = async (patient) => {
        const pId = patient.id || patient.patientId || patient.patientid || patient.clientid;
        const pName = getPatientDisplayName(patient);
        const pUhid = patient.uhid || patient.clientid || patient.patient_barcode_no || pId;

        currentData.patient = { ...patient, id: pId, patientId: pId, name: pName, uhid: pUhid };
        currentData.patientName = pName;
        currentData.uhid = pUhid;
        currentData.patientId = pId;

        setIsTyping(true);
        let rooms = [];
        try {
          rooms = await fetchPanchkarmaRooms();
        } catch (e) {
          console.error("fetchPanchkarmaRooms error:", e);
        }
        setIsTyping(false);

        currentData.panchkarmaRooms = rooms;
        const roomOptions = rooms.slice(0, 6).map((r) => ({
          label: `🚪 ${r.otRoomName}`,
          value: `ROOM_${r.id}`,
          room: r,
        }));
        if (roomOptions.length === 0) {
          roomOptions.push({ label: "🚪 Therapy Room 1 (Default)", value: "ROOM_1", room: { id: 1, otRoomName: "Therapy Room 1" } });
        }
        roomOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_ROOM", data: currentData });
        pushBotMessage(
          `Patient: **${pName}** *(UHID: ${pUhid})*\n\n` +
          `**Step 2 of 7: Select Therapy Room** 🚪\n` +
          `Please select the Panchkarma / Therapy room:`,
          roomOptions
        );
      };

      // Helper: Advance to Category Selection
      const advanceToCategory = (room) => {
        currentData.selectedRoom = room;
        setSession({ ...session, step: "SELECT_CATEGORY", data: currentData });
        pushBotMessage(
          `Room: **${room.otRoomName}**\n\n` +
          `**Step 3 of 7: Select Booking Category** 📋\n` +
          `Please select booking category:`,
          [
            { label: "📅 Planned Therapy", value: "CAT_planned", variant: "primary" },
            { label: "🚨 Unplanned Session", value: "CAT_unPlanned" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Advance to Procedure Selection
      const advanceToProcedure = async (category) => {
        currentData.otCategory = category;
        setIsTyping(true);
        let procedures = [];
        try {
          procedures = await fetchPanchkarmaProcedures(0);
        } catch (e) {
          console.error("fetchPanchkarmaProcedures error:", e);
        }
        setIsTyping(false);

        currentData.procedures = procedures;
        const procOptions = procedures.slice(0, 8).map((p) => ({
          label: `🌿 ${p.procedureName}`,
          value: `PROC_${p.procedureId}`,
          procedure: p,
        }));
        procOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_PROCEDURE", data: currentData });
        pushBotMessage(
          `Category: **${category === "planned" ? "Planned" : "Unplanned"}**\n\n` +
          `**Step 4 of 7: Select Panchkarma Therapy / Procedure** 🌿\n` +
          `Choose from the therapies below, or type procedure name (e.g. 'Abhyanga', 'Shirodhara', 'Basti', 'Nasya'):`,
          procOptions
        );
      };

      // Helper: Advance to Consultant Selection
      const advanceToConsultant = async (proc) => {
        currentData.selectedProcedure = proc;
        setIsTyping(true);
        let consultants = [];
        try {
          consultants = await fetchPanchkarmaConsultants();
        } catch (e) {
          console.error("fetchPanchkarmaConsultants error:", e);
        }
        setIsTyping(false);

        currentData.consultants = consultants;
        const consultantOptions = consultants.slice(0, 8).map((c) => ({
          label: `👨‍⚕️ ${c.surgeonName}`,
          value: `CONSULTANT_${c.surgeonId}`,
          consultant: c,
        }));
        consultantOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_CONSULTANT", data: currentData });
        pushBotMessage(
          `Therapy: **${proc.procedureName}**\n\n` +
          `**Step 5 of 7: Select Ayush Consultant** 👨‍⚕️\n` +
          `Select the prescribing / supervising Ayurvedic consultant:`,
          consultantOptions
        );
      };

      // Helper: Advance to Therapist Selection
      const advanceToTherapist = async (consultant) => {
        currentData.selectedConsultant = consultant;
        currentData.assistingSurgeonList = [
          {
            assistingSurgeonId: 0,
            assistingSurgeonName: null,
            id: 0,
            otId: 0,
            practitionerName: null,
            surgeonId: consultant.surgeonId,
            surgeonName: consultant.surgeonName,
          },
        ];

        setIsTyping(true);
        let therapists = [];
        try {
          therapists = await fetchPanchkarmaTherapists();
        } catch (e) {
          console.error("fetchPanchkarmaTherapists error:", e);
        }
        setIsTyping(false);

        currentData.therapists = therapists;
        const therapistOptions = therapists.slice(0, 6).map((t) => ({
          label: `💆 ${t.assistingSurgeonName}`,
          value: `THERAPIST_${t.assistingSurgeonId}`,
          therapist: t,
        }));
        therapistOptions.push({
          label: "⏩ Clinic Assigned Therapist",
          value: "THERAPIST_0",
          therapist: null,
        });
        therapistOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_THERAPIST", data: currentData });
        pushBotMessage(
          `Consultant: **${consultant.surgeonName}**\n\n` +
          `**Step 6 of 7: Select Panchkarma Therapist** 💆\n` +
          `Select attending therapist or proceed with clinic assignment:`,
          therapistOptions
        );
      };

      // Helper: Advance to Schedule
      const advanceToSchedule = (therapist) => {
        currentData.selectedTherapist = therapist;
        if (therapist && therapist.assistingSurgeonId) {
          currentData.assistingSurgeonList.push({
            assistingSurgeonId: therapist.assistingSurgeonId,
            assistingSurgeonName: therapist.assistingSurgeonName,
            id: 0,
            otId: 0,
            practitionerName: null,
            surgeonId: 0,
            surgeonName: null,
          });
        }

        const defaultDate = currentData.otDate || getTodayDate();
        const defaultStartTime = currentData.startTime || "10:00";
        const defaultDuration = currentData.otDuration || 45;
        const calculatedEnd = calculatePanchkarmaEndTime(defaultStartTime, defaultDuration);
        currentData.endTime = calculatedEnd;

        setSession({ ...session, step: "SELECT_SCHEDULE", data: currentData });
        pushBotMessage(
          `Therapist: **${therapist?.assistingSurgeonName || "Clinic Assigned"}**\n\n` +
          `**Step 7 of 7: Select Therapy Date & Time** ⏱️\n\n` +
          `• Date: **${defaultDate}**\n` +
          `• Slot: **${defaultStartTime} to ${calculatedEnd}** (${defaultDuration} mins)\n\n` +
          `Choose a slot below, or type custom slot (e.g. *09:30, 45 mins*):`,
          [
            { label: "⏱️ 09:00 AM (45 min)", value: "TIME_09:00_45", variant: "primary" },
            { label: "⏱️ 10:30 AM (45 min)", value: "TIME_10:30_45" },
            { label: "⏱️ 12:00 PM (60 min)", value: "TIME_12:00_60" },
            { label: "⏱️ 03:00 PM (45 min)", value: "TIME_15:00_45" },
            { label: "✅ Keep Default & Proceed", value: "PROCEED_SCHEDULE" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Present Confirmation Summary
      const presentConfirmation = () => {
        setSession({ ...session, step: "CONFIRM_BOOKING", data: currentData });
        pushBotMessage(
          `🌿 **Panchkarma Booking Summary (SAVEOTRECORD)**:\n\n` +
          `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid})*\n` +
          `• 🚪 **Therapy Room**: ${currentData.selectedRoom.otRoomName}\n` +
          `• 📋 **Category**: ${currentData.otCategory === "planned" ? "Planned Therapy" : "Unplanned"}\n` +
          `• 🌿 **Therapy**: ${currentData.selectedProcedure.procedureName}\n` +
          `• 👨‍⚕️ **Consultant**: ${currentData.selectedConsultant.surgeonName}\n` +
          `• 💆 **Therapist**: ${currentData.selectedTherapist?.assistingSurgeonName || "Clinic Assigned"}\n` +
          `• 📅 **Date**: ${currentData.otDate}\n` +
          `• ⏰ **Time Slot**: ${currentData.startTime} - ${currentData.endTime} (${currentData.otDuration} min)\n` +
          `• 🏢 **Branch ID**: ${localStorage.getItem("branch_id") || "1"}\n\n` +
          `Would you like to confirm and book this Panchkarma therapy session?`,
          [
            { label: "🌿 Confirm & Book Panchkarma", value: "CONFIRM_SAVE_PANCHKARMA", variant: "primary" },
            { label: "🔄 Start Over", value: "START_OVER" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Step 1: PATIENT_SEARCH
      if (currentStep === "PATIENT_SEARCH") {
        if (!cleanInput) {
          pushBotMessage("Please enter a valid Patient Name, UHID:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients.length === 1) {
          await advanceToRoom(patients[0]);
        } else if (patients.length > 1) {
          currentData.candidatePatients = patients;
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.clientid || p.patient_barcode_no || p.id || "";
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PAT_${p.id || p.clientid}`,
              patient: p,
            };
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT_FROM_LIST", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient for Panchkarma booking:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patients found matching "**${cleanInput}**". Please check the spelling or try searching by UHID or mobile number:`,
            [
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 1b: SELECT_PATIENT_FROM_LIST
      if (currentStep === "SELECT_PATIENT_FROM_LIST") {
        let chosen = selectedOption?.patient;
        if (!chosen && cleanInput.startsWith("PAT_")) {
          const id = cleanInput.replace("PAT_", "");
          chosen = currentData.candidatePatients?.find(
            (p) => String(p.id) === id || String(p.clientid) === id
          );
        }
        if (!chosen && cleanInput) {
          chosen = currentData.candidatePatients?.find(
            (p) =>
              getPatientDisplayName(p).toLowerCase().includes(cleanInput.toLowerCase()) ||
              String(p.uhid || p.clientid).includes(cleanInput)
          );
        }
        if (chosen) {
          await advanceToRoom(chosen);
        } else {
          pushBotMessage("Please select one of the matching patients above or type 'cancel':", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 2: SELECT_ROOM
      if (currentStep === "SELECT_ROOM") {
        let chosenRoom = selectedOption?.room;
        if (!chosenRoom && cleanInput.startsWith("ROOM_")) {
          const id = cleanInput.replace("ROOM_", "");
          chosenRoom = currentData.panchkarmaRooms?.find((r) => String(r.id) === id);
        }
        if (!chosenRoom && cleanInput) {
          chosenRoom = currentData.panchkarmaRooms?.find((r) =>
            r.otRoomName?.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }
        if (!chosenRoom && currentData.panchkarmaRooms && currentData.panchkarmaRooms.length > 0) {
          chosenRoom = currentData.panchkarmaRooms[0];
        }
        if (chosenRoom) {
          advanceToCategory(chosenRoom);
        } else {
          pushBotMessage("Please select a valid Panchkarma / Therapy Room from the list:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 3: SELECT_CATEGORY
      if (currentStep === "SELECT_CATEGORY") {
        let category = "planned";
        if (cleanInput.includes("unPlanned") || cleanInput.toLowerCase().includes("emergency")) {
          category = "unPlanned";
        }
        await advanceToProcedure(category);
        return;
      }

      // Step 4: SELECT_PROCEDURE
      if (currentStep === "SELECT_PROCEDURE") {
        let chosenProc = selectedOption?.procedure;
        if (!chosenProc && cleanInput.startsWith("PROC_")) {
          const id = cleanInput.replace("PROC_", "");
          chosenProc = currentData.procedures?.find((p) => String(p.procedureId) === id);
        }
        if (!chosenProc && cleanInput) {
          chosenProc = currentData.procedures?.find((p) =>
            p.procedureName?.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }
        if (chosenProc) {
          await advanceToConsultant(chosenProc);
        } else {
          const filtered = currentData.procedures?.filter((p) =>
            p.procedureName?.toLowerCase().includes(cleanInput.toLowerCase())
          );
          if (filtered && filtered.length > 0) {
            const opts = filtered.slice(0, 6).map((p) => ({
              label: `🌿 ${p.procedureName}`,
              value: `PROC_${p.procedureId}`,
              procedure: p,
            }));
            opts.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });
            pushBotMessage(`Found **${filtered.length} therapies** matching "${cleanInput}". Please choose:`, opts);
          } else {
            pushBotMessage("Could not find that therapy. Please choose from below or search another name:", [
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]);
          }
        }
        return;
      }

      // Step 5: SELECT_CONSULTANT
      if (currentStep === "SELECT_CONSULTANT") {
        let chosenConsultant = selectedOption?.consultant;
        if (!chosenConsultant && cleanInput.startsWith("CONSULTANT_")) {
          const id = cleanInput.replace("CONSULTANT_", "");
          chosenConsultant = currentData.consultants?.find((c) => String(c.surgeonId) === id);
        }
        if (!chosenConsultant && cleanInput) {
          chosenConsultant = currentData.consultants?.find((c) =>
            c.surgeonName?.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }
        if (chosenConsultant) {
          await advanceToTherapist(chosenConsultant);
        } else {
          pushBotMessage("Please select an Ayush consultant from the options above:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 6: SELECT_THERAPIST
      if (currentStep === "SELECT_THERAPIST") {
        let chosenTherapist = selectedOption?.therapist;
        if (!chosenTherapist && cleanInput.startsWith("THERAPIST_")) {
          const id = cleanInput.replace("THERAPIST_", "");
          chosenTherapist = currentData.therapists?.find((t) => String(t.assistingSurgeonId) === id);
        }
        if (!chosenTherapist && cleanInput && cleanInput !== "THERAPIST_0") {
          chosenTherapist = currentData.therapists?.find((t) =>
            t.assistingSurgeonName?.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }
        advanceToSchedule(chosenTherapist || null);
        return;
      }

      // Step 7: SELECT_SCHEDULE
      if (currentStep === "SELECT_SCHEDULE") {
        if (cleanInput.startsWith("TIME_")) {
          const parts = cleanInput.replace("TIME_", "").split("_");
          currentData.startTime = parts[0] || "10:00";
          currentData.otDuration = Number(parts[1]) || 45;
          currentData.durationMinute = currentData.otDuration;
          currentData.endTime = calculatePanchkarmaEndTime(currentData.startTime, currentData.otDuration);
        } else if (cleanInput !== "PROCEED_SCHEDULE" && cleanInput) {
          const matchTime = cleanInput.match(/(\d{1,2}:\d{2})/);
          if (matchTime) {
            currentData.startTime = matchTime[1];
          }
          const matchDur = cleanInput.match(/(\d{2,3})\s*(min|m)/i);
          if (matchDur) {
            currentData.otDuration = Number(matchDur[1]);
            currentData.durationMinute = currentData.otDuration;
          }
          currentData.endTime = calculatePanchkarmaEndTime(currentData.startTime, currentData.otDuration);
        }
        presentConfirmation();
        return;
      }

      // Step 8: CONFIRM_BOOKING
      if (currentStep === "CONFIRM_BOOKING") {
        if (cleanInput === "CONFIRM_SAVE_PANCHKARMA" || cleanInput.toLowerCase().includes("confirm")) {
          setIsTyping(true);
          const bookingPayload = {
            patientId: currentData.patientId,
            otCategory: currentData.otCategory || "planned",
            procedureId: currentData.selectedProcedure?.procedureId,
            procedureName: currentData.selectedProcedure?.procedureName,
            ipdNo: currentData.patient?.admissionid || 0,
            startTime: currentData.startTime,
            endTime: currentData.endTime,
            otDuration: currentData.otDuration,
            otDate: currentData.otDate,
            otRoomId: currentData.selectedRoom?.id,
            anesthesiaId: 0,
            assistingSurgeonList: currentData.assistingSurgeonList || [],
            otNotes: currentData.otNotes || "",
            departmentId: currentData.departmentId || 0,
            otTokenNo: currentData.otTokenNo || "",
          };

          const result = await bookPanchkarmaSchedule(bookingPayload);
          setIsTyping(false);

          if (result && result.success) {
            setSession(initialSession);
            pushBotMessage(
              `🎉 **Panchkarma Therapy Booked Successfully!**\n\n` +
              `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid})*\n` +
              `• 🚪 **Therapy Room**: ${currentData.selectedRoom.otRoomName}\n` +
              `• 🌿 **Therapy**: ${currentData.selectedProcedure.procedureName}\n` +
              `• 👨‍⚕️ **Consultant**: ${currentData.selectedConsultant.surgeonName}\n` +
              `• 💆 **Therapist**: ${currentData.selectedTherapist?.assistingSurgeonName || "Assigned by clinic"}\n` +
              `• 📅 **Date & Time**: ${currentData.otDate} at ${currentData.startTime} - ${currentData.endTime}\n` +
              `• 📋 **Booking Type**: PANCHKARMA (Status: Active)\n\n` +
              `The therapy session has been recorded in SmartCare Ayush Panchkarma schedule.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ **Failed to Book Panchkarma**: ${result?.message || "Server error while saving Panchkarma record"}. Would you like to try again?`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_SAVE_PANCHKARMA", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
          return;
        }
      }
    },
    [session, pushBotMessage, cancelFlow, startBookPanchkarmaFlow]
  );

  // 9. Request Prescription Step Handler (Doctor / Clinical Prescribing)
  const handleRequestPrescriptionStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Prescription request cancelled.");
        return;
      }

      if (cleanInput === "START_OVER") {
        startRequestPrescriptionFlow();
        return;
      }

      // Helper: Advance to Doctor Selection
      const advanceToDoctor = async (patient) => {
        const pId = patient.id || patient.patientId || patient.patientid || patient.clientid;
        const pName = getPatientDisplayName(patient);
        const pUhid = patient.uhid || patient.clientid || patient.patient_barcode_no || pId;

        currentData.patient = { ...patient, id: pId, patientId: pId, name: pName, uhid: pUhid };
        currentData.patientName = pName;
        currentData.uhid = pUhid;
        currentData.patientId = pId;

        setIsTyping(true);
        let doctors = [];
        try {
          doctors = await fetchDoctors();
        } catch (e) {
          console.error("fetchDoctors error:", e);
        }
        setIsTyping(false);

        currentData.doctors = doctors;
        const docOptions = doctors.slice(0, 6).map((d) => ({
          label: `👨‍⚕️ ${d.name}${d.specializationName ? ` (${d.specializationName})` : ""}`,
          value: `DOC_${d.id}`,
          doctor: d,
        }));
        docOptions.push({ label: "⏩ Treating Physician / Self", value: "DOC_0" });
        docOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_DOCTOR", data: currentData });
        pushBotMessage(
          `Patient: **${pName}** *(UHID: ${pUhid})*\n\n` +
          `**Step 2 of 6: Select Prescribing Doctor** 👨‍⚕️\n` +
          `Select the prescribing physician or consultant:`,
          docOptions
        );
      };

      // Helper: Advance to Medicine Search
      const advanceToMedicineSearch = (doctor) => {
        if (doctor) {
          currentData.doctor = doctor;
          currentData.practitionerId = doctor.id || 0;
        }
        setSession({ ...session, step: "SEARCH_MEDICINE", data: currentData });
        pushBotMessage(
          `Prescribing Doctor: **${currentData.doctor?.name || "Treating Physician"}**\n\n` +
          `**Step 3 of 6: Search Medication** 🔍💊\n` +
          `Please type the **Medicine Name or Salt** to search (e.g. *Paracetamol*, *Amoxicillin*, *Pantoprazole*, *Cetirizine*):`,
          [
            { label: "💊 Paracetamol 650mg", value: "MED_Paracetamol 650" },
            { label: "💊 Pantoprazole 40mg", value: "MED_Pantoprazole 40" },
            { label: "💊 Amoxicillin 500mg", value: "MED_Amoxicillin 500" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Advance to Frequency Selection
      const advanceToFrequency = async (med) => {
        setIsTyping(true);
        currentData.pendingMedicine = { ...med };
        let masters = currentData.prescriptionMasters;
        if (!masters) {
          masters = await fetchPrescriptionMaster();
          currentData.prescriptionMasters = masters;
        }

        // Fetch pre-filled default medicine details from ADDMEDICINEDETAILS (same as UI form)
        let medDetails = null;
        try {
          medDetails = await fetchMedicineDetails(med, currentData.patient?.weight || 0);
        } catch (_) { }
        setIsTyping(false);

        if (medDetails) {
          if (medDetails.strength) currentData.pendingMedicine.strength = medDetails.strength;
          if (medDetails.type) currentData.pendingMedicine.type = medDetails.type;
          if (medDetails.route) currentData.pendingMedicine.route = medDetails.route;
          if (medDetails.dosage) currentData.pendingMedicine.dosage = medDetails.dosage;
          if (medDetails.doseFreq) currentData.defaultFrequency = medDetails.doseFreq;
          if (medDetails.instruction) currentData.defaultInstruction = medDetails.instruction;
          if (medDetails.days) currentData.defaultDays = medDetails.days;
        }

        const freqList = (masters?.frequencies && masters.frequencies.length > 0
          ? masters.frequencies
          : DEFAULT_FREQUENCIES
        ).slice(0, 6);

        const freqOptions = freqList.map((f, idx) => ({
          label: `⏰ ${f.name || f.value}`,
          value: `FREQ_${f.value || f.name}`,
          variant:
            (currentData.defaultFrequency &&
              (f.value === currentData.defaultFrequency || f.name === currentData.defaultFrequency)) ||
              idx === 0
              ? "primary"
              : undefined,
        }));
        freqOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_FREQUENCY", data: currentData });
        pushBotMessage(
          `Selected: **${med.fullName}**\n` +
          `• Form/Type: **${currentData.pendingMedicine.type || "TAB"}** | Strength: **${currentData.pendingMedicine.strength || "Standard"}** | Route: **${currentData.pendingMedicine.route || "Oral"}**\n\n` +
          `**Step 4 of 6: Select Dosage Frequency** ⏰\n` +
          `Choose how often the patient should take this medicine (or type a custom frequency like *1-0-1*):`,
          freqOptions
        );
      };

      // Helper: Advance to Duration Selection
      const advanceToDuration = (freq) => {
        currentData.frequency = normalizeFrequency(freq);
        const defDays = Number(currentData.defaultDays) || 5;
        const durList = [3, 5, 7, 10, 14];
        if (defDays && !durList.includes(defDays)) {
          durList.unshift(defDays);
        }
        const durOptions = durList.slice(0, 5).map((d) => ({
          label: `📅 ${d} Days`,
          value: `DUR_${d}`,
          variant: d === defDays ? "primary" : undefined,
        }));
        durOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_DURATION", data: currentData });
        pushBotMessage(
          `Frequency: **${currentData.frequency}**\n\n` +
          `**Step 5 of 6: Select Duration (Days)** 📅\n` +
          `Choose duration or type number of days (e.g. *3*, *5*, *7*, *10*):`,
          durOptions
        );
      };

      // Helper: Advance to Timing Instruction
      const advanceToInstruction = (days, qty) => {
        currentData.duration = days;
        currentData.qty = qty;
        const masters = currentData.prescriptionMasters;
        const instList = (masters?.instructions && masters.instructions.length > 0
          ? masters.instructions
          : DEFAULT_INSTRUCTIONS
        ).slice(0, 6);

        const instOptions = instList.map((i, idx) => ({
          label: `🍽️ ${i.name}`,
          value: `INST_${i.name}`,
          variant:
            (currentData.defaultInstruction &&
              i.name.toLowerCase().includes(currentData.defaultInstruction.toLowerCase())) ||
              idx === 0
              ? "primary"
              : undefined,
        }));
        instOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_INSTRUCTION", data: currentData });
        pushBotMessage(
          `Duration: **${days} Days** • Calculated Dispense Qty: **${qty}**\n\n` +
          `**Step 6 of 6: Select Timing Instruction** 🍽️\n` +
          `Choose timing instruction from hospital master or type custom instructions:`,
          instOptions
        );
      };

      // Helper: Advance to Medication List / Action
      const advanceToMedicineAction = (rawInstruction) => {
        const instruction = normalizeInstruction(rawInstruction);
        const med = currentData.pendingMedicine;
        const exists = currentData.medicines.some(
          (m) => m.medicineId === med.medicineId && m.name === med.name
        );
        const freq = normalizeFrequency(currentData.frequency);
        const catId = med.catalogueId || med.productMasterId || med.medicineId || med.id || 0;
        if (!exists) {
          currentData.medicines.push({
            medicineId: med.medicineId,
            catalogueId: catId,
            productMasterId: catId,
            name: med.name,
            fullName: med.fullName,
            type: med.type || "TAB",
            strength: med.strength || "",
            dosage: "1",
            frequency: freq,
            dose: freq,
            duration: currentData.duration,
            days: currentData.duration,
            qty: currentData.qty,
            route: "Oral",
            instruction: instruction,
            remark: instruction,
          });
        }
        currentData.pendingMedicine = null;

        const medListText = currentData.medicines
          .map(
            (m, idx) =>
              `${idx + 1}. 💊 **${m.fullName}**\n` +
              `   • Frequency: **${m.frequency}** | Duration: **${m.days} Days** | Qty: **${m.qty}** | *${m.instruction}*`
          )
          .join("\n\n");

        setSession({ ...session, step: "MEDICINE_ACTION", data: currentData });
        pushBotMessage(
          `✅ **Added ${med.name} to prescription!**\n\n` +
          `**Current Prescribed Medicines (${currentData.medicines.length} item(s)):**\n\n${medListText}\n\n` +
          `Would you like to prescribe another medicine or proceed to review & submit?`,
          [
            { label: "➕ Add Another Medicine", value: "ADD_MORE_MED", variant: "primary" },
            { label: "🏪 Select Pharmacy & Review", value: "PROCEED_TO_PHARMACY" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Helper: Advance to Pharmacy Selection & Confirmation
      const advanceToPharmacy = async () => {
        setIsTyping(true);
        let locations = [];
        try {
          locations = await fetchPharmacyLocations();
        } catch (e) {
          console.error("fetchPharmacyLocations error:", e);
        }
        setIsTyping(false);

        currentData.pharmacyLocations = locations;
        if (locations.length === 1) {
          currentData.pharmacyLocationId = locations[0].id;
          currentData.pharmacyLocationName = locations[0].name;
          presentConfirmation();
          return;
        }

        const locOptions = locations.map((loc) => ({
          label: `🏪 ${loc.name}`,
          value: `PHARM_${loc.id}`,
          location: loc,
        }));
        locOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_PHARMACY", data: currentData });
        pushBotMessage(
          `**Select Dispensing Pharmacy Location** 🏪\n\n` +
          `Where should this prescription be routed for dispensing?`,
          locOptions
        );
      };

      // Helper: Present Confirmation Summary
      const presentConfirmation = () => {
        const isIpd = Boolean(currentData.patient?.admissionid || currentData.patient?.admissionId);
        const encounterText = isIpd
          ? `IPD Inhouse (Ward: ${currentData.patient?.wardname || currentData.patient?.wardid || "General"}, Bed: ${currentData.patient?.bedname || currentData.patient?.bedid || "Assigned"})`
          : "OPD Outpatient Consultation";

        const medLines = currentData.medicines
          .map(
            (m, idx) =>
              `${idx + 1}. **${m.fullName}**\n` +
              `   • Dose: **${m.dosage}** | Frequency: **${m.frequency}** | Duration: **${m.days} Days**\n` +
              `   • Dispense Qty: **${m.qty}** | Timing: *${m.instruction}*`
          )
          .join("\n\n");

        setSession({ ...session, step: "CONFIRM_PRESCRIPTION", data: currentData });
        pushBotMessage(
          `📋 **Prescription Request Summary (SAVEPRESCRIPTIONRECORD)**:\n\n` +
          `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid})*\n` +
          `• 🏥 **Encounter**: ${encounterText}\n` +
          `• 👨‍⚕️ **Prescribing Doctor**: ${currentData.doctor?.name || "Treating Physician"}\n` +
          `• 🏪 **Dispensing Pharmacy**: ${currentData.pharmacyLocationName || "Main Hospital Pharmacy"}\n\n` +
          `**Medications Prescribed (${currentData.medicines.length}):**\n\n${medLines}\n\n` +
          `Would you like to confirm and submit this prescription to the pharmacy?`,
          [
            { label: "💊 Confirm & Request Prescription", value: "CONFIRM_SAVE_PRESCRIPTION", variant: "primary" },
            { label: "➕ Add More Medicine", value: "ADD_MORE_MED" },
            { label: "🔄 Start Over", value: "START_OVER" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
      };

      // Step 1: PATIENT_SEARCH
      if (currentStep === "PATIENT_SEARCH") {
        if (!cleanInput) {
          pushBotMessage("Please enter a valid Patient Name, UHID:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        setIsTyping(true);
        const patients = await searchPatients(cleanInput);
        setIsTyping(false);

        if (patients.length === 1) {
          await advanceToDoctor(patients[0]);
        } else if (patients.length > 1) {
          currentData.candidatePatients = patients;
          const patientOptions = patients.slice(0, 5).map((p) => {
            const pName = getPatientDisplayName(p);
            const pUhid = p.uhid || p.clientid || p.patient_barcode_no || p.id || "";
            return {
              label: `👤 ${pName} (${pUhid})`,
              value: `PAT_${p.id || p.clientid}`,
              patient: p,
            };
          });
          patientOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

          setSession({ ...session, step: "SELECT_PATIENT_FROM_LIST", data: currentData });
          pushBotMessage(
            `Found **${patients.length} matching patients**. Please select the patient for prescription:`,
            patientOptions
          );
        } else {
          pushBotMessage(
            `No patients found matching "**${cleanInput}**". Please check spelling or search by UHID / mobile number:`,
            [
              { label: "➕ Register New Patient", action: "TRIGGER_FLOW", flow: "PATIENT_REGISTRATION" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
        }
        return;
      }

      // Step 1b: SELECT_PATIENT_FROM_LIST
      if (currentStep === "SELECT_PATIENT_FROM_LIST") {
        let chosen = selectedOption?.patient;
        if (!chosen && cleanInput.startsWith("PAT_")) {
          const id = cleanInput.replace("PAT_", "");
          chosen = currentData.candidatePatients?.find(
            (p) => String(p.id) === id || String(p.clientid) === id
          );
        }
        if (!chosen && cleanInput) {
          chosen = currentData.candidatePatients?.find(
            (p) =>
              getPatientDisplayName(p).toLowerCase().includes(cleanInput.toLowerCase()) ||
              String(p.uhid || p.clientid).includes(cleanInput)
          );
        }
        if (chosen) {
          await advanceToDoctor(chosen);
        } else {
          pushBotMessage("Please select one of the matching patients above or type 'cancel':", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 2: SELECT_DOCTOR
      if (currentStep === "SELECT_DOCTOR") {
        let chosenDoc = selectedOption?.doctor;
        if (!chosenDoc && cleanInput.startsWith("DOC_")) {
          const id = cleanInput.replace("DOC_", "");
          if (id === "0") {
            chosenDoc = { id: 0, name: "Treating Physician" };
          } else {
            chosenDoc = currentData.doctors?.find((d) => String(d.id) === id);
          }
        }
        if (!chosenDoc && cleanInput) {
          chosenDoc = currentData.doctors?.find((d) =>
            d.name?.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }
        if (!chosenDoc) {
          chosenDoc = { id: 0, name: "Treating Physician" };
        }
        advanceToMedicineSearch(chosenDoc);
        return;
      }

      // Step 3: SEARCH_MEDICINE
      if (currentStep === "SEARCH_MEDICINE") {
        let searchQuery = cleanInput;
        if (searchQuery.startsWith("MED_")) {
          searchQuery = searchQuery.replace("MED_", "");
        }
        if (!searchQuery) {
          pushBotMessage("Please type a medicine name to search:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
          return;
        }

        setIsTyping(true);
        const meds = await searchMedicines(searchQuery);
        setIsTyping(false);

        if (meds.length === 0) {
          pushBotMessage(
            `No medications found matching "**${searchQuery}**". Please check the spelling or search by generic salt:`,
            [
              { label: "🔄 Search Paracetamol", value: "MED_Paracetamol" },
              { label: "🔄 Search Pantoprazole", value: "MED_Pantoprazole" },
              { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
            ]
          );
          return;
        }

        currentData.searchedMedicines = meds;
        const medOptions = meds.slice(0, 6).map((m) => ({
          label: `💊 ${m.fullName}`,
          value: `SELECT_MED_${m.medicineId}`,
          medicine: m,
        }));
        medOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        setSession({ ...session, step: "SELECT_MEDICINE_FROM_SEARCH", data: currentData });
        pushBotMessage(
          `Found **${meds.length} medication(s)** for "${searchQuery}". Please select the medicine to prescribe:`,
          medOptions
        );
        return;
      }

      // Step 3b: SELECT_MEDICINE_FROM_SEARCH
      if (currentStep === "SELECT_MEDICINE_FROM_SEARCH") {
        let chosenMed = selectedOption?.medicine;
        if (!chosenMed && cleanInput.startsWith("SELECT_MED_")) {
          const id = cleanInput.replace("SELECT_MED_", "");
          chosenMed = currentData.searchedMedicines?.find((m) => String(m.medicineId) === id);
        }
        if (!chosenMed && cleanInput) {
          chosenMed = currentData.searchedMedicines?.find((m) =>
            m.name?.toLowerCase().includes(cleanInput.toLowerCase()) ||
            m.fullName?.toLowerCase().includes(cleanInput.toLowerCase())
          );
        }

        if (chosenMed) {
          // Safety check: Avoid adding duplicate medicine in same prescription
          const alreadyAdded = currentData.medicines.some(
            (m) => m.medicineId === chosenMed.medicineId
          );
          if (alreadyAdded) {
            pushBotMessage(
              `⚠️ **Safety Alert**: **${chosenMed.name}** is already in this prescription!\n\n` +
              `Would you like to search a different medicine or proceed to review?`,
              [
                { label: "🔍 Search Different Medicine", value: "ADD_MORE_MED" },
                { label: "🏪 Proceed to Review", value: "PROCEED_TO_PHARMACY" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
            return;
          }
          await advanceToFrequency(chosenMed);
        } else {
          pushBotMessage("Please select a medication from the list above or type a new medicine name:", [
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]);
        }
        return;
      }

      // Step 4: SELECT_FREQUENCY
      if (currentStep === "SELECT_FREQUENCY") {
        let freq = normalizeFrequency(cleanInput);
        advanceToDuration(freq);
        return;
      }

      // Step 5: SELECT_DURATION
      if (currentStep === "SELECT_DURATION") {
        let days = 5;
        if (cleanInput.startsWith("DUR_")) {
          days = Number.parseInt(cleanInput.replace("DUR_", ""), 10) || 5;
        } else if (cleanInput) {
          const match = cleanInput.match(/\d+/);
          if (match) days = Number.parseInt(match[0], 10);
        }
        const qty = calculatePrescriptionQuantity(currentData.frequency, days);
        advanceToInstruction(days, qty);
        return;
      }

      // Step 6: SELECT_INSTRUCTION
      if (currentStep === "SELECT_INSTRUCTION") {
        let inst = normalizeInstruction(cleanInput);
        advanceToMedicineAction(inst);
        return;
      }

      // Step 7: MEDICINE_ACTION
      if (currentStep === "MEDICINE_ACTION") {
        if (cleanInput === "ADD_MORE_MED") {
          advanceToMedicineSearch(currentData.doctor);
          return;
        }
        if (cleanInput === "PROCEED_TO_PHARMACY") {
          await advanceToPharmacy();
          return;
        }
      }

      // Step 8: SELECT_PHARMACY
      if (currentStep === "SELECT_PHARMACY") {
        let chosenLoc = selectedOption?.location;
        if (!chosenLoc && cleanInput.startsWith("PHARM_")) {
          const id = cleanInput.replace("PHARM_", "");
          chosenLoc = currentData.pharmacyLocations?.find((l) => String(l.id) === id);
        }
        if (chosenLoc) {
          currentData.pharmacyLocationId = chosenLoc.id;
          currentData.pharmacyLocationName = chosenLoc.name;
        }
        presentConfirmation();
        return;
      }

      // Step 9: CONFIRM_PRESCRIPTION
      if (currentStep === "CONFIRM_PRESCRIPTION") {
        if (cleanInput === "ADD_MORE_MED") {
          advanceToMedicineSearch(currentData.doctor);
          return;
        }

        if (cleanInput === "CONFIRM_SAVE_PRESCRIPTION" || cleanInput.toLowerCase().includes("confirm")) {
          setIsTyping(true);
          const result = await savePrescription({
            patient: currentData.patient,
            medicines: currentData.medicines,
            pharmacyLocationId: currentData.pharmacyLocationId,
            practitionerId: currentData.practitionerId,
            remark: currentData.remark || "Prescription requested via SmartCare AI",
            followUpDays: currentData.followUpDays || 0,
          });
          setIsTyping(false);

          if (result && result.success) {
            setSession(initialSession);
            const medSummary = currentData.medicines
              .map((m, i) => `${i + 1}. **${m.fullName}** — ${m.frequency} × ${m.days}d (Qty: ${m.qty})`)
              .join("\n");

            pushBotMessage(
              `🎉 **Prescription Requested Successfully!**\n\n` +
              `• 👤 **Patient**: ${currentData.patientName} *(UHID: ${currentData.uhid})*\n` +
              `• 🏥 **Prescription ID**: #${result.id || "Active"}\n` +
              `• 🏪 **Routed To**: ${currentData.pharmacyLocationName || "Main Hospital Pharmacy"}\n\n` +
              `**Medications (${currentData.medicines.length}):**\n${medSummary}\n\n` +
              `The prescription has been safely saved and routed to the pharmacy dispensing desk.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ **Failed to Request Prescription**: ${result?.message || "Server error while saving prescription"}. Would you like to try again?`,
              [
                { label: "🔄 Try Again", value: "CONFIRM_SAVE_PRESCRIPTION", variant: "primary" },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
          return;
        }
      }
    },
    [session, pushBotMessage, cancelFlow, startRequestPrescriptionFlow]
  );

  // 11. Support Ticket Step Handler (Aligned 100% with SupportPage.js)
  const handleSupportTicketStep = useCallback(
    async (input, selectedOption) => {
      const cleanInput = (selectedOption?.value || input || "").trim();
      const currentStep = session.step;
      const currentData = { ...session.data };

      if (cleanInput.toUpperCase() === "CANCEL" || selectedOption?.value === "CANCEL") {
        cancelFlow("Support ticket request cancelled.");
        return;
      }

      // Step 1: QUERY_TYPE
      if (currentStep === "QUERY_TYPE") {
        let chosenQuery = selectedOption?.queryType;
        if (!chosenQuery && cleanInput.startsWith("QUERY_")) {
          chosenQuery = cleanInput.replace("QUERY_", "");
        }
        if (!chosenQuery) {
          const num = parseInt(cleanInput, 10);
          if (!isNaN(num) && num >= 1 && num <= QUERY_TYPES.length) {
            chosenQuery = QUERY_TYPES[num - 1];
          }
        }
        if (!chosenQuery) {
          const found = QUERY_TYPES.find(
            (q) =>
              q.toLowerCase() === cleanInput.toLowerCase() ||
              cleanInput.toLowerCase().includes(q.toLowerCase())
          );
          chosenQuery = found || cleanInput || "Other";
        }

        currentData.queryType = chosenQuery;
        currentData.priority = PRIORITY_MAP[chosenQuery] || "MEDIUM";

        // Fetch modules from API (matching SupportPage.js lines 235-253)
        setIsTyping(true);
        const moduleList = await fetchSupportModules();
        setIsTyping(false);

        currentData.availableModules = moduleList;
        setSession({
          active: true,
          flowType: "SUPPORT_TICKET",
          step: "SELECT_MODULE",
          data: currentData,
        });

        const modOptions = (moduleList || []).map((m, idx) => {
          const modName = m.moduleName || m.name || String(m);
          return {
            label: `${idx + 1}. ${modName}`,
            value: `MOD_${modName}`,
            moduleName: modName,
            index: idx + 1,
          };
        });
        if (!modOptions.some((m) => m.moduleName?.toLowerCase().includes("other"))) {
          const nextIdx = modOptions.length + 1;
          modOptions.push({
            label: `${nextIdx}. General / Other`,
            value: "MOD_General / Other",
            moduleName: "General / Other",
            index: nextIdx,
          });
        }
        modOptions.push({ label: "❌ Cancel", value: "CANCEL", variant: "cancel" });

        pushBotMessage(
          `🎫 **Selected Query Type**: **${chosenQuery}** *(Priority: ${currentData.priority})*\n\n` +
          `**Select Module / Feature (Step 2 of 4)**:\n` +
          `Please select the affected section below *(scroll to view all ${modOptions.length - 1} modules ↕)*, click an option, or type the number / name:`,
          modOptions
        );
        return;
      }

      // Step 2: SELECT_MODULE
      if (currentStep === "SELECT_MODULE") {
        let chosenMod = selectedOption?.moduleName;
        if (!chosenMod && cleanInput.startsWith("MOD_")) {
          chosenMod = cleanInput.replace("MOD_", "");
        }
        if (!chosenMod) {
          const num = parseInt(cleanInput, 10);
          const savedModules = currentData.availableModules || [];
          if (!isNaN(num) && num >= 1) {
            if (num <= savedModules.length) {
              const target = savedModules[num - 1];
              chosenMod = target.moduleName || target.name || String(target);
            } else if (num === savedModules.length + 1) {
              chosenMod = "General / Other";
            }
          }
        }
        if (!chosenMod) {
          const savedModules = currentData.availableModules || [];
          const found = savedModules.find((m) => {
            const name = (m.moduleName || m.name || "").toLowerCase();
            return (
              name === cleanInput.toLowerCase() ||
              cleanInput.toLowerCase().includes(name)
            );
          });
          if (found) {
            chosenMod = found.moduleName || found.name;
          } else {
            chosenMod = cleanInput || "General";
          }
        }

        currentData.module = chosenMod;
        const storedMobile = (
          localStorage.getItem("MobileNumber") ||
          localStorage.getItem("UserMobile") ||
          ""
        )
          .replace(/\D/g, "")
          .slice(-10);
        currentData.alternateMobile = storedMobile;

        setSession({
          active: true,
          flowType: "SUPPORT_TICKET",
          step: "ENTER_COMMENT",
          data: currentData,
        });

        pushBotMessage(
          `🏷️ **Module**: **${chosenMod}**\n\n` +
          `📝 **Issue Description / Details (Step 3 of 4)**:\n` +
          `Please type a brief explanation of your issue, question, or request into the chat (max 250 characters):`,
          [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
        );
        return;
      }

      // Step 4: ENTER_COMMENT
      if (currentStep === "ENTER_COMMENT") {
        const comment = (input || cleanInput || "").trim();
        if (!comment) {
          pushBotMessage(
            "⚠️ Please type a description of your issue or request so our support team can understand it:",
            [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
          );
          return;
        }

        currentData.comment = comment.slice(0, 250);

        setSession({
          active: true,
          flowType: "SUPPORT_TICKET",
          step: "ATTACH_DOCUMENT",
          data: currentData,
        });

        pushBotMessage(
          `📝 **Description Recorded**:\n"${currentData.comment}"\n\n` +
          `📎 **Attach Document / Screenshot (Step 4 of 4 — Optional)**:\n` +
          `Would you like to attach an error screenshot, photo, or document (max 1 MB) to assist with diagnosing the issue?`,
          [
            {
              label: "📎 Upload Document / Screenshot",
              value: "TRIGGER_FILE_UPLOAD",
              variant: "primary",
            },
            {
              label: "⏩ Skip Document Upload",
              value: "SKIP_DOCUMENT",
            },
            {
              label: "❌ Cancel",
              value: "CANCEL",
              variant: "cancel",
            },
          ]
        );
        return;
      }

      // Step 5: ATTACH_DOCUMENT
      if (currentStep === "ATTACH_DOCUMENT") {
        if (cleanInput.toUpperCase() === "TRIGGER_FILE_UPLOAD") {
          ticketFileInputRef.current?.click();
          return;
        }

        if (
          cleanInput.toUpperCase() === "SKIP_DOCUMENT" ||
          cleanInput.toUpperCase() === "SKIP" ||
          cleanInput.toLowerCase() === "no" ||
          cleanInput.toLowerCase().includes("skip")
        ) {
          currentData.file = null;
          currentData.fileName = "";

          setSession({
            active: true,
            flowType: "SUPPORT_TICKET",
            step: "CONFIRM_TICKET",
            data: currentData,
          });

          pushBotMessage(
            `📋 **Support Ticket Confirmation Summary**\n\n` +
            `• 🎫 **Query Type**: ${currentData.queryType}\n` +
            `• 🏷️ **Module**: ${currentData.module || "General"}\n` +
            `• ⚡ **Priority**: **${currentData.priority || "MEDIUM"}**\n` +
            `• 📱 **Contact Mobile**: ${currentData.alternateMobile ? `+91 ${currentData.alternateMobile}` : "*None specified*"}\n` +
            `• 📝 **Description**: "${currentData.comment}"\n` +
            `• 📎 **Attached Document**: *None*\n` +
            `• 👤 **Created By**: ${localStorage.getItem("UserId") || "Current User"}\n\n` +
            `Please review the ticket summary above and click **Confirm & Submit Ticket** to raise it.`,
            [
              {
                label: "✅ Confirm & Submit Ticket",
                value: "CONFIRM_SUBMIT_TICKET",
                variant: "primary",
              },
              {
                label: "✏️ Edit Description",
                value: "EDIT_COMMENT",
              },
              {
                label: "❌ Cancel",
                value: "CANCEL",
                variant: "cancel",
              },
            ]
          );
          return;
        }

        pushBotMessage(
          `Would you like to attach an error screenshot or document, or skip to confirmation?`,
          [
            { label: "📎 Upload Document / Screenshot", value: "TRIGGER_FILE_UPLOAD", variant: "primary" },
            { label: "⏩ Skip Document Upload", value: "SKIP_DOCUMENT" },
            { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
          ]
        );
        return;
      }

      // Step 6: CONFIRM_TICKET
      if (currentStep === "CONFIRM_TICKET") {
        if (cleanInput === "EDIT_COMMENT") {
          setSession({
            active: true,
            flowType: "SUPPORT_TICKET",
            step: "ENTER_COMMENT",
            data: currentData,
          });
          pushBotMessage(
            `📝 **Please enter the updated issue description (max 250 characters)**:`,
            [{ label: "❌ Cancel", value: "CANCEL", variant: "cancel" }]
          );
          return;
        }

        if (
          cleanInput === "CONFIRM_SUBMIT_TICKET" ||
          cleanInput.toLowerCase().includes("confirm") ||
          cleanInput.toLowerCase().includes("submit")
        ) {
          setIsTyping(true);
          const result = await createSupportTicket({
            queryType: currentData.queryType,
            module: currentData.module,
            alternateMobile: currentData.alternateMobile,
            comment: currentData.comment,
            priority: currentData.priority,
          }, currentData.file);
          setIsTyping(false);

          if (result && result.success) {
            setSession(initialSession);
            pushBotMessage(
              `🎉 **Support Ticket Created Successfully!**\n\n` +
              `• 🎫 **Query Type**: ${currentData.queryType}\n` +
              `• 🏷️ **Module**: ${currentData.module || "General"}\n` +
              `• ⚡ **Priority**: ${currentData.priority || "MEDIUM"}\n` +
              `• 📱 **Contact**: ${currentData.alternateMobile ? `+91 ${currentData.alternateMobile}` : "*Not provided*"}\n` +
              `• 📝 **Description**: "${currentData.comment}"\n` +
              (currentData.fileName ? `• 📎 **Attached Document**: ${currentData.fileName}\n` : "") +
              `\nOur SmartCare technical support team has received your ticket and will take action shortly. You can track this in **Settings → Support**.`,
              [
                { label: "🏠 Main Menu", value: "MAIN_MENU", variant: "primary" },
              ]
            );
          } else {
            pushBotMessage(
              `❌ **Failed to Create Support Ticket**: ${result?.message || "Server communication error."
              }\n\nWould you like to try again?`,
              [
                {
                  label: "🔄 Try Again",
                  value: "CONFIRM_SUBMIT_TICKET",
                  variant: "primary",
                },
                { label: "❌ Cancel", value: "CANCEL", variant: "cancel" },
              ]
            );
          }
          return;
        }
      }
    },
    [session, cancelFlow, pushBotMessage]
  );

  // ─── Option Click Dispatcher ────────────────────────────────────────────────
  const handleOptionClick = useCallback(
    (option) => {
      // Direct file upload trigger for Support Ticket attachment
      if (option.value === "TRIGGER_FILE_UPLOAD") {
        ticketFileInputRef.current?.click();
        return;
      }

      pushUserMessage(option.label);

      // Handle Main Menu click anywhere across the chatbot
      if (
        option.value === "MAIN_MENU" ||
        option.action === "MAIN_MENU" ||
        (option.label && option.label.toLowerCase().includes("main menu"))
      ) {
        showMainMenu();
        return;
      }

      // Handle direct flow triggers from knowledge responses or buttons
      if (option.action === "TRIGGER_FLOW" || option.flow) {
        if (option.flow && option.flow !== "FORGOT_PASSWORD" && !isServiceActive(option.flow)) {
          pushBotMessage("⚠️ This service is currently inactive.");
          return;
        }
        if (option.flow === "PATIENT_REGISTRATION") startPatientRegistration();
        else if (option.flow === "ADD_CHARGE") startAddChargeFlow();
        else if (option.flow === "BOOK_OT") startBookOtFlow();
        else if (option.flow === "BOOK_PANCHKARMA") startBookPanchkarmaFlow();
        else if (option.flow === "REQUEST_PRESCRIPTION") startRequestPrescriptionFlow();
        else if (option.flow === "REQUEST_INVESTIGATION") startRequestInvestigation();
        else if (option.flow === "RECORD_VITALS") startVitalsFlow();
        else if (option.flow === "CHANGE_PAYMENT_MODE") startPaymentModeFlow();
        else if (option.flow === "OPD_BOOKING") startOpdBooking();
        else if (option.flow === "IPD_ADMISSION") startIpdAdmission();
        else if (option.flow === "FORGOT_PASSWORD") startForgotPassword();
        else if (option.flow === "SUPPORT_TICKET") startSupportTicketFlow();
        return;
      }

      if (session.active) {
        if (session.flowType === "PATIENT_REGISTRATION") {
          handlePatientRegistrationStep("", option);
        } else if (session.flowType === "ADD_CHARGE") {
          handleAddChargeStep("", option);
        } else if (session.flowType === "BOOK_OT") {
          handleBookOtStep("", option);
        } else if (session.flowType === "BOOK_PANCHKARMA") {
          handleBookPanchkarmaStep("", option);
        } else if (session.flowType === "REQUEST_PRESCRIPTION") {
          handleRequestPrescriptionStep("", option);
        } else if (session.flowType === "REQUEST_INVESTIGATION") {
          handleRequestInvestigationStep("", option);
        } else if (session.flowType === "RECORD_VITALS") {
          handleVitalsStep("", option);
        } else if (session.flowType === "CHANGE_PAYMENT_MODE") {
          handlePaymentModeStep("", option);
        } else if (session.flowType === "OPD_BOOKING") {
          handleOpdBookingStep("", option);
        } else if (session.flowType === "IPD_ADMISSION") {
          handleIpdAdmissionStep("", option);
        } else if (session.flowType === "FORGOT_PASSWORD") {
          handleForgotPasswordStep("", option);
        } else if (session.flowType === "SUPPORT_TICKET") {
          handleSupportTicketStep("", option);
        }
      }
    },
    [
      pushUserMessage,
      session,
      showMainMenu,
      startPatientRegistration,
      startAddChargeFlow,
      startBookOtFlow,
      startBookPanchkarmaFlow,
      startRequestPrescriptionFlow,
      startRequestInvestigation,
      startVitalsFlow,
      startPaymentModeFlow,
      startOpdBooking,
      startIpdAdmission,
      startForgotPassword,
      startSupportTicketFlow,
      handlePatientRegistrationStep,
      handleAddChargeStep,
      handleBookOtStep,
      handleBookPanchkarmaStep,
      handleRequestPrescriptionStep,
      handleRequestInvestigationStep,
      handleVitalsStep,
      handlePaymentModeStep,
      handleOpdBookingStep,
      handleIpdAdmissionStep,
      handleForgotPasswordStep,
      handleSupportTicketStep,
    ]
  );

  // ─── Main Send Message Function ─────────────────────────────────────────────
  const sendMessage = useCallback(
    (text) => {
      const trimmed = (typeof text === "string" ? text : inputValue).trim();
      const currentFile = attachedFile;
      const currentPreview = attachedPreview;

      if (!trimmed && !currentFile) return;

      const userText = trimmed || (currentFile ? `📎 ${currentFile.name}` : "");
      pushUserMessage(userText, currentFile, currentPreview);
      setInputValue("");
      setAttachedFile(null);
      setAttachedPreview(null);
      const lower = (trimmed || "").toLowerCase();

      // 1. Check for global cancel / exit / stop commands
      if (
        lower === "cancel" ||
        lower === "exit" ||
        lower === "stop" ||
        lower === "quit" ||
        lower === "abort" ||
        lower === "reset" ||
        lower === "start over" ||
        lower === "cancel flow"
      ) {
        cancelFlow("Flow cancelled.");
        return;
      }

      // 1.1 Check for Main Menu / Service list commands
      if (
        lower === "main menu" ||
        lower === "menu" ||
        lower === "mainmenu" ||
        lower === "home" ||
        lower === "services" ||
        lower === "all services" ||
        lower === "service list" ||
        lower === "11 services" ||
        lower === "show menu" ||
        lower === "back to menu" ||
        lower === "options" ||
        lower.includes("main menu")
      ) {
        showMainMenu();
        return;
      }

      // 2. If currently in an active conversational flow, route directly to active flow step handler
      let resolvedOption = null;
      if (session.active) {
        const lastBotMsg = [...messages].reverse().find(
          (m) => m.sender === "bot" && m.options && m.options.length > 0
        );

        if (lastBotMsg && lastBotMsg.options) {
          const numMatch = trimmed.match(/^#?(\d{1,2})\.?$/);
          if (numMatch) {
            const targetNum = parseInt(numMatch[1], 10);
            const idx = targetNum - 1;

            // Only resolve by index if the options are explicitly numbered (e.g. "1. OPD" or opt.index === targetNum)
            const isExplicitlyNumbered = lastBotMsg.options.some(
              (opt) => /^\d+\./.test(opt.label || "") || opt.index != null
            );

            if (isExplicitlyNumbered) {
              const matchedByLabel = lastBotMsg.options.find(
                (opt) =>
                  opt.index === targetNum ||
                  new RegExp(`^#?${targetNum}\\.`).test(opt.label || "")
              );
              if (matchedByLabel) {
                resolvedOption = matchedByLabel;
              } else if (idx >= 0 && idx < lastBotMsg.options.length) {
                resolvedOption = lastBotMsg.options[idx];
              }
            } else {
              // Options are unnumbered (e.g. ["3 Days", "5 Days", "Cancel"] or ["Male", "Female", "Cancel"])
              // Only match if the option value or label directly equals the numeric input
              const directMatch = lastBotMsg.options.find(
                (opt) =>
                  String(opt.value || "").toLowerCase() === trimmed.toLowerCase() ||
                  String(opt.label || "").toLowerCase() === trimmed.toLowerCase()
              );
              if (directMatch) {
                resolvedOption = directMatch;
              }
            }
          } else {
            const cleanLower = lower.replace(/^[0-9]+\.\s*/, "").trim();
            const matchedOpt = lastBotMsg.options.find((opt) => {
              const optLabel = (opt.label || "").toLowerCase().replace(/^[0-9]+\.\s*/, "").trim();
              const optVal = (opt.value || "").toString().toLowerCase();
              return (
                optLabel === cleanLower ||
                optVal === cleanLower ||
                (opt.name && opt.name.toLowerCase() === cleanLower)
              );
            });
            if (matchedOpt) {
              resolvedOption = matchedOpt;
            }
          }
        }

        // Always route directly to the active flow step handler (do not fall through to service starters)
        if (session.flowType === "PATIENT_REGISTRATION") {
          handlePatientRegistrationStep(trimmed, resolvedOption);
        } else if (session.flowType === "ADD_CHARGE") {
          handleAddChargeStep(trimmed, resolvedOption);
        } else if (session.flowType === "BOOK_OT") {
          handleBookOtStep(trimmed, resolvedOption);
        } else if (session.flowType === "BOOK_PANCHKARMA") {
          handleBookPanchkarmaStep(trimmed, resolvedOption);
        } else if (session.flowType === "REQUEST_PRESCRIPTION") {
          handleRequestPrescriptionStep(trimmed, resolvedOption);
        } else if (session.flowType === "REQUEST_INVESTIGATION") {
          handleRequestInvestigationStep(trimmed, resolvedOption);
        } else if (session.flowType === "RECORD_VITALS") {
          handleVitalsStep(trimmed, resolvedOption);
        } else if (session.flowType === "CHANGE_PAYMENT_MODE") {
          handlePaymentModeStep(trimmed, resolvedOption);
        } else if (session.flowType === "OPD_BOOKING") {
          handleOpdBookingStep(trimmed, resolvedOption);
        } else if (session.flowType === "IPD_ADMISSION") {
          handleIpdAdmissionStep(trimmed, resolvedOption);
        } else if (session.flowType === "FORGOT_PASSWORD") {
          handleForgotPasswordStep(trimmed, resolvedOption);
        } else if (session.flowType === "SUPPORT_TICKET") {
          handleSupportTicketStep(trimmed, resolvedOption);
        }
        return;
      }

      // 2. Dynamic numeric flow selection (1 to WELCOME_SERVICES.length) based on active services
      const wordToNum = {
        one: 1, two: 2, three: 3, four: 4, five: 5,
        six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
      };
      const numMatch = trimmed.match(/^#?(\d{1,2})\.?$/);
      const selectedNum = numMatch ? parseInt(numMatch[1], 10) : (wordToNum[lower] || null);

      const triggerFlowByName = (flow) => {
        if (!isServiceActive(flow)) return false;
        if (flow === "REQUEST_PRESCRIPTION") startRequestPrescriptionFlow();
        else if (flow === "BOOK_OT") startBookOtFlow();
        else if (flow === "BOOK_PANCHKARMA") startBookPanchkarmaFlow();
        else if (flow === "PATIENT_REGISTRATION") startPatientRegistration();
        else if (flow === "ADD_CHARGE") startAddChargeFlow();
        else if (flow === "RECORD_VITALS") startVitalsFlow();
        else if (flow === "CHANGE_PAYMENT_MODE") startPaymentModeFlow();
        else if (flow === "OPD_BOOKING") startOpdBooking();
        else if (flow === "IPD_ADMISSION") startIpdAdmission();
        else if (flow === "REQUEST_INVESTIGATION") startRequestInvestigation();
        else if (flow === "SUPPORT_TICKET") startSupportTicketFlow();
        else return false;
        return true;
      };

      if (selectedNum !== null && selectedNum >= 1 && selectedNum <= WELCOME_SERVICES.length) {
        const matchedService = WELCOME_SERVICES[selectedNum - 1];
        if (matchedService && triggerFlowByName(matchedService.flow)) {
          return;
        }
      }

      // 1. Request Prescription
      if (
        isServiceActive("REQUEST_PRESCRIPTION") &&
        (lower.includes("request prescription") ||
          lower.includes("prescription") ||
          lower.includes("prescribe") ||
          lower.includes("prescribe medicine") ||
          lower.includes("medicine request") ||
          lower === "rx" ||
          lower === "medicine" ||
          lower === "medication")
      ) {
        startRequestPrescriptionFlow();
        return;
      }

      // 2. Book OT
      if (
        isServiceActive("BOOK_OT") &&
        (lower.includes("book ot") ||
          lower.includes("ot booking") ||
          lower.includes("operation theatre") ||
          lower.includes("book operation theatre") ||
          lower.includes("ot schedule") ||
          lower.includes("surgery booking") ||
          lower === "ot" ||
          lower === "surgery")
      ) {
        startBookOtFlow();
        return;
      }

      // 3. Book Panchkarma
      if (
        isServiceActive("BOOK_PANCHKARMA") &&
        (lower.includes("book panchkarma") ||
          lower.includes("panchkarma booking") ||
          lower.includes("panchakarma") ||
          lower.includes("book panchakarma") ||
          lower.includes("panchkarma therapy") ||
          lower.includes("ayurvedic therapy") ||
          lower === "panchkarma" ||
          lower === "panchakarma")
      ) {
        startBookPanchkarmaFlow();
        return;
      }

      // 4. Register New Patient
      if (
        isServiceActive("PATIENT_REGISTRATION") &&
        (lower.includes("register patient") ||
          lower.includes("register new patient") ||
          lower.includes("add patient") ||
          lower.includes("new patient") ||
          lower.includes("patient registration") ||
          lower === "register" ||
          lower === "registration")
      ) {
        startPatientRegistration();
        return;
      }

      // 5. Add Patient Charge
      if (
        isServiceActive("ADD_CHARGE") &&
        (lower.includes("add charge") ||
          lower.includes("add charges") ||
          lower.includes("charge patient") ||
          lower.includes("patient charge") ||
          lower.includes("create charge") ||
          lower.includes("billing charge") ||
          lower.includes("hospital charge") ||
          lower.includes("add bill") ||
          lower === "charge" ||
          lower === "charges")
      ) {
        startAddChargeFlow();
        return;
      }

      // 6. Record Vitals
      if (
        isServiceActive("RECORD_VITALS") &&
        (lower.includes("vitals") ||
          lower.includes("record vitals") ||
          lower.includes("patient vitals") ||
          lower.includes("save vitals") ||
          lower.includes("check vitals") ||
          lower.includes("bp check") ||
          lower === "vital")
      ) {
        startVitalsFlow();
        return;
      }

      // 7. Change Advance Payment Mode
      if (
        isServiceActive("CHANGE_PAYMENT_MODE") &&
        (lower.includes("payment mode") ||
          lower.includes("advance payment") ||
          lower.includes("change advance payment mode") ||
          lower.includes("change payment mode") ||
          lower.includes("update payment mode") ||
          lower.includes("paymode") ||
          lower.includes("change paymode") ||
          lower.includes("credit account") ||
          lower === "payment")
      ) {
        startPaymentModeFlow();
        return;
      }

      // 8. Book OPD Appointment
      if (
        isServiceActive("OPD_BOOKING") &&
        (lower.includes("book opd") ||
          lower.includes("opd appointment") ||
          lower.includes("book appointment") ||
          lower.includes("doctor appointment") ||
          lower.includes("opd booking") ||
          lower === "appointment" ||
          lower === "opd")
      ) {
        startOpdBooking();
        return;
      }

      // 9. IPD Admission
      if (
        isServiceActive("IPD_ADMISSION") &&
        (lower.includes("admit ipd") ||
          lower.includes("ipd admission") ||
          lower.includes("admit patient") ||
          lower.includes("bed admission") ||
          lower.includes("ipd booking") ||
          lower === "ipd" ||
          lower === "admission")
      ) {
        startIpdAdmission();
        return;
      }

      // 10. Request Investigation
      if (
        isServiceActive("REQUEST_INVESTIGATION") &&
        (lower.includes("request investigation") ||
          lower.includes("investigation") ||
          lower.includes("lab test") ||
          lower.includes("pathology test") ||
          lower.includes("test request") ||
          lower.includes("radiology test") ||
          lower === "investigations" ||
          lower === "lab")
      ) {
        startRequestInvestigation();
        return;
      }

      // 11. Other (Support Ticket / Help)
      if (
        isServiceActive("SUPPORT_TICKET") &&
        (lower === "other" ||
          lower === "others" ||
          lower.includes("support ticket") ||
          lower.includes("raise ticket") ||
          lower.includes("create ticket") ||
          lower.includes("new ticket") ||
          lower.includes("support page") ||
          lower.includes("help & support"))
      ) {
        startSupportTicketFlow();
        return;
      }

      if (
        lower.includes("forgot password") ||
        lower.includes("reset password") ||
        lower.includes("change password") ||
        lower.includes("recover password") ||
        lower.includes("password bhul") ||
        lower.includes("account recovery")
      ) {
        startForgotPassword();
        return;
      }

      // 4. Fallback to Knowledge Base Response
      setIsTyping(true);
      setTimeout(() => {
        const { text: botReply, options: replyOptions } = getBotResponse(trimmed);
        setIsTyping(false);
        const defaultOptions = WELCOME_SERVICES;
        const finalOptions = replyOptions && replyOptions.length > 0 ? replyOptions : defaultOptions;
        pushBotMessage(botReply, finalOptions);
        if (!isOpen) setUnreadCount((c) => c + 1);
      }, TYPING_DELAY_MS);
    },
    [
      inputValue,
      attachedFile,
      attachedPreview,
      session,
      messages,
      pushUserMessage,
      pushBotMessage,
      isOpen,
      cancelFlow,
      showMainMenu,
      startPatientRegistration,
      startAddChargeFlow,
      startBookOtFlow,
      startBookPanchkarmaFlow,
      startRequestPrescriptionFlow,
      startRequestInvestigation,
      startVitalsFlow,
      startPaymentModeFlow,
      startOpdBooking,
      startIpdAdmission,
      startForgotPassword,
      startSupportTicketFlow,
      handlePatientRegistrationStep,
      handleAddChargeStep,
      handleBookOtStep,
      handleBookPanchkarmaStep,
      handleRequestPrescriptionStep,
      handleRequestInvestigationStep,
      handleVitalsStep,
      handlePaymentModeStep,
      handleOpdBookingStep,
      handleIpdAdmissionStep,
      handleForgotPasswordStep,
      handleSupportTicketStep,
    ]
  );

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // ─── Voice / Speech Recognition Handler ───────────────────────────────────
  const abortListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (e) { }
    }
    setIsListening(false);
    isListeningRef.current = false;
    setInputValue("");
  }, []);

  const toggleListening = useCallback(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      pushBotMessage(
        "⚠️ **Voice Recognition Not Supported**: Your current browser does not support Speech Recognition. Please use **Google Chrome** or **Microsoft Edge** to use voice commands."
      );
      return;
    }

    if (isListeningRef.current) {
      // User tapped mic button to stop and submit immediately
      try {
        recognitionRef.current?.stop();
      } catch (e) { }
      setIsListening(false);
      isListeningRef.current = false;
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = "en-IN";
      recognition.maxAlternatives = 1;

      let finalCapturedText = "";

      recognition.onstart = () => {
        setIsListening(true);
        isListeningRef.current = true;
      };

      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalCapturedText += transcript;
          } else {
            interim += transcript;
          }
        }
        const currentSpoken = (finalCapturedText || interim).trim();
        if (currentSpoken) {
          setInputValue(currentSpoken);
        }
      };

      recognition.onerror = (event) => {
        console.warn("Speech recognition error:", event.error);
        setIsListening(false);
        isListeningRef.current = false;
        if (event.error === "not-allowed") {
          pushBotMessage(
            "🎙️ **Microphone Access Blocked**: Please allow microphone permission in your browser address bar to control SmartCare AI via voice."
          );
        } else if (event.error === "audio-capture") {
          pushBotMessage(
            "🎙️ **No Microphone Detected**: Please check that your microphone is plugged in and enabled in Windows sound settings."
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        isListeningRef.current = false;
        const textToSend = (finalCapturedText || inputRef.current?.value || "").trim();
        if (textToSend) {
          sendMessage(textToSend);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error("Speech recognition start failed:", err);
      setIsListening(false);
      isListeningRef.current = false;
    }
  }, [pushBotMessage, sendMessage]);

  const resetChat = () => {
    if (recognitionRef.current && isListeningRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (e) { }
    }
    setIsListening(false);
    isListeningRef.current = false;
    setSession(initialSession);
    setAttachedFile(null);
    setAttachedPreview(null);
    setIsDragging(false);
    setMessages([
      {
        id: Date.now(),
        sender: "bot",
        text: WELCOME_MESSAGE_TEXT,
        options: WELCOME_SERVICES,
        noScroll: true,
        timestamp: new Date(),
      },
    ]);
    setUnreadCount(0);
  };

  return (
    <>
      {/* ── Floating Trigger Button ── */}
      {!isOpen && (
        <button
          className={`sc-chatbot-fab ${hasBottomBtn ? "has-bottom-btn" : ""}`}
          onClick={() => {
            setIsOpen(true);
            setIsMinimized(false);
          }}
          title="Chat with SmartCare AI"
          aria-label="Open chatbot"
        >
          <BsChatDotsFill className="sc-chatbot-fab-icon" />
          {unreadCount > 0 && (
            <span className="sc-chatbot-badge">{unreadCount}</span>
          )}
          <span className="sc-chatbot-fab-pulse" />
        </button>
      )}

      {/* ── Chat Window ── */}
      {isOpen && (
        <div
          className={`sc-chatbot-window ${isMinimized ? "sc-chatbot-minimized" : ""} ${isMaximized && !isMinimized ? "sc-chatbot-maximized" : ""} ${hasBottomBtn ? "has-bottom-btn" : ""}`}
          onDragOver={handleDragOver}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {/* Drag & Drop Visual Overlay */}
          {isDragging && (
            <div className="sc-chatbot-dropzone-overlay">
              <div className="sc-dropzone-content">
                <FiUploadCloud size={46} className="sc-dropzone-icon" />
                <div className="sc-dropzone-text">Drop your file or screenshot here</div>
                <div className="sc-dropzone-subtext">Max upload size: 1 MB (PNG, JPG, PDF, DOC)</div>
              </div>
            </div>
          )}

          {/* Header */}
          <div
            className="sc-chatbot-header"
            onClick={(e) => {
              if (isMinimized && !e.target.closest("button")) {
                setIsMinimized(false);
              }
            }}
          >
            <div className="sc-chatbot-header-left">
              <div className="sc-chatbot-avatar-wrap">
                <BsRobot className="sc-chatbot-header-avatar" />
                <span className="sc-chatbot-status-dot" />
              </div>
              <div>
                <div className="sc-chatbot-header-name">{BOT_NAME}</div>
                <div className="sc-chatbot-header-status">
                  {isTyping ? "Typing..." : "Online • Always ready"}
                </div>
              </div>
            </div>
            <div className="sc-chatbot-header-actions">
              <button
                className="sc-chatbot-icon-btn"
                onClick={resetChat}
                title="Reset conversation"
              >
                <FiRefreshCw size={14} />
              </button>
              {/* Minimize button commented out as requested */}
              {/* <button
                className="sc-chatbot-icon-btn"
                onClick={() => setIsMinimized(!isMinimized)}
                title={isMinimized ? "Restore chat" : "Minimize to dock"}
                aria-label={isMinimized ? "Restore chat" : "Minimize chat"}
              >
                <FiMinus size={14} />
              </button> */}
              <button
                className="sc-chatbot-icon-btn"
                onClick={() => {
                  if (isMinimized) setIsMinimized(false);
                  setIsMaximized(!isMaximized);
                }}
                title={isMaximized ? "Restore window size" : "Maximize window (Full Screen)"}
                aria-label={isMaximized ? "Restore window" : "Maximize window"}
              >
                {isMaximized ? <FiMinimize2 size={14} /> : <FiMaximize2 size={14} />}
              </button>
              <button
                className="sc-chatbot-icon-btn sc-chatbot-close-btn"
                onClick={() => {
                  abortListening();
                  setIsOpen(false);
                }}
                title="Close chat"
              >
                <FiX size={16} />
              </button>
            </div>
          </div>

          {/* Body — hidden when minimized */}
          {!isMinimized && (
            <>
              {/* Messages Area */}
              <div className="sc-chatbot-messages">
                {messages.map((msg, msgIndex) => {
                  const isNoScroll = msg.noScroll || msgIndex === 0 || msg.id === 1;
                  return (
                    <div
                      key={msg.id}
                      className={`sc-chatbot-msg-row ${msg.sender === "user"
                        ? "sc-chatbot-msg-user"
                        : "sc-chatbot-msg-bot"
                        } ${msg.widget ? "has-widget-msg" : ""} ${!isNoScroll && msg.options && msg.options.length > 8
                          ? "has-vertical-options"
                          : ""
                        }`}
                    >
                      {msg.sender === "bot" && (
                        <div className="sc-chatbot-msg-avatar bot-avatar">
                          <BsRobot size={14} />
                        </div>
                      )}
                      <div className="sc-chatbot-bubble-wrap">
                        <div
                          className={`sc-chatbot-bubble ${msg.sender === "user"
                            ? "bubble-user"
                            : "bubble-bot"
                            }`}
                        >
                          {/* Attached image or document preview inside user bubble */}
                          {msg.sender === "user" && msg.file && (
                            <div className="sc-msg-bubble-attachment">
                              {msg.filePreview ? (
                                <img
                                  src={msg.filePreview}
                                  alt={msg.file.name || "Attachment"}
                                  className="sc-msg-bubble-image"
                                  onClick={() => window.open(msg.filePreview, "_blank")}
                                  title="Click to view full image"
                                />
                              ) : (
                                <div className="sc-msg-bubble-doc">
                                  <FiFileText size={16} />
                                  <span>{msg.file.name}</span>
                                </div>
                              )}
                            </div>
                          )}
                          <div
                            dangerouslySetInnerHTML={{
                              __html: formatMessage(msg.text),
                            }}
                          />
                          {/* Interactive Option Chips inside bubble (WhatsApp style) */}
                          {msg.options && msg.options.length > 0 && (() => {
                            const hasSlotCards = msg.options.some((o) => o.isSlotCard);
                            const showSearchFilter = !isNoScroll && !hasSlotCards && msg.options.length > 8;
                            const optQuery = (optionSearchMap[msg.id] || "").trim().toLowerCase();
                            const visibleOptions =
                              showSearchFilter && optQuery
                                ? msg.options.filter(
                                  (opt) =>
                                    opt.variant === "cancel" ||
                                    opt.value === "CANCEL" ||
                                    String(opt.label || "").toLowerCase().includes(optQuery)
                                )
                                : msg.options;

                            return (
                              <div className="sc-msg-options-container">
                                {showSearchFilter && (
                                  <input
                                    type="text"
                                    className="sc-msg-options-search"
                                    placeholder={`🔍 Search from ${msg.options.length} options...`}
                                    value={optionSearchMap[msg.id] || ""}
                                    onChange={(e) =>
                                      setOptionSearchMap((prev) => ({
                                        ...prev,
                                        [msg.id]: e.target.value,
                                      }))
                                    }
                                  />
                                )}
                                {!isNoScroll && visibleOptions.length > 8 && (
                                  <div className="sc-msg-options-scroll-hint">
                                    <span>
                                      ↕ Scroll to view all ({visibleOptions.length})
                                      options
                                    </span>
                                  </div>
                                )}
                                <div
                                  className={`sc-msg-options ${hasSlotCards
                                    ? "sc-msg-options-slot-grid"
                                    : isNoScroll || msg.options.length <= 8
                                      ? "sc-msg-options-no-scroll"
                                      : "sc-msg-options-vertical"
                                    }`}
                                  onWheel={(e) => {
                                    if (hasSlotCards || (!isNoScroll && visibleOptions.length > 8)) {
                                      e.stopPropagation();
                                    }
                                  }}
                                >
                                  {visibleOptions.map((opt, idx) => (
                                    <button
                                      key={idx}
                                      className={`sc-msg-option-chip ${opt.variant || ""} ${opt.isSlotCard ? "sc-slot-card" : ""
                                        } ${opt.isSlotAction ? "sc-slot-action-full" : ""}`}
                                      onClick={() => !opt.disabled && handleOptionClick(opt)}
                                      disabled={isTyping || Boolean(opt.disabled)}
                                    >
                                      {opt.isSlotCard ? (
                                        <>
                                          <span className="sc-slot-card-time">{opt.label}</span>
                                          <span className="sc-slot-card-status">{opt.subLabel}</span>
                                        </>
                                      ) : (
                                        opt.label
                                      )}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                        <div className="sc-chatbot-timestamp">
                          {formatTime(msg.timestamp)}
                        </div>
                      </div>
                      {msg.sender === "user" && (
                        <div className="sc-chatbot-msg-avatar user-avatar">
                          <BsPerson size={14} />
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Typing Indicator */}
                {isTyping && (
                  <div className="sc-chatbot-msg-row sc-chatbot-msg-bot">
                    <div className="sc-chatbot-msg-avatar bot-avatar">
                      <BsRobot size={14} />
                    </div>
                    <div className="sc-chatbot-bubble bubble-bot sc-chatbot-typing-bubble">
                      <span className="sc-dot" />
                      <span className="sc-dot" />
                      <span className="sc-dot" />
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Staged Attached File Preview Chip above Input */}
              {attachedFile && (
                <div className="sc-attached-file-preview">
                  <div className="sc-attached-file-left">
                    {attachedPreview ? (
                      <img
                        src={attachedPreview}
                        alt="Preview"
                        className="sc-attached-thumb"
                      />
                    ) : (
                      <div className="sc-attached-icon-wrap">
                        <FiFileText size={18} />
                      </div>
                    )}
                    <div className="sc-attached-info">
                      <div className="sc-attached-name" title={attachedFile.name}>
                        {attachedFile.name}
                      </div>
                      <div className="sc-attached-size">
                        {Math.round(attachedFile.size / 1024)} KB
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sc-attached-remove-btn"
                    onClick={() => {
                      setAttachedFile(null);
                      setAttachedPreview(null);
                    }}
                    title="Remove file"
                  >
                    <FiX size={14} />
                  </button>
                </div>
              )}

              {/* Active Voice Listening Banner */}
              {isListening && (
                <div className="sc-chatbot-listening-bar">
                  <div style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                    <span className="sc-listening-wave">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                    <span className="sc-listening-text">
                      Listening... Speak your command or reply
                    </span>
                  </div>
                  <button
                    type="button"
                    className="sc-listening-stop-btn"
                    onClick={abortListening}
                    title="Cancel voice input"
                  >
                    <FiX size={13} />
                  </button>
                </div>
              )}

              {/* Input Area */}
              <div className="sc-chatbot-input-area">
                {/* Hidden File Input for Support Ticket & General Attachment Upload */}
                <input
                  type="file"
                  ref={ticketFileInputRef}
                  style={{ display: "none" }}
                  onChange={handleTicketFileSelect}
                  accept="image/*,.pdf,.doc,.docx,.txt"
                />
                <button
                  type="button"
                  className="sc-chatbot-clip-btn"
                  onClick={() => ticketFileInputRef.current?.click()}
                  title="Attach file or screenshot"
                  aria-label="Attach file"
                >
                  <FiPaperclip size={18} />
                </button>
                <button
                  type="button"
                  className={`sc-chatbot-mic-btn ${isListening ? "listening" : ""}`}
                  onClick={toggleListening}
                  title={isListening ? "Listening... Click to stop & send" : "Speak voice command (Hands-free Mic)"}
                  aria-label="Voice input"
                >
                  {isListening ? <FiMicOff size={18} /> : <FiMic size={18} />}
                </button>
                <textarea
                  ref={inputRef}
                  className="sc-chatbot-input"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  placeholder={
                    isListening
                      ? "Listening... Speak your command now..."
                      : session.active
                        ? "Type or speak (🎙️) your reply or select an option..."
                        : "Type, speak (🎙️), or paste file..."
                  }
                  rows={1}
                />
                <button
                  className={`sc-chatbot-send-btn ${inputValue.trim() || attachedFile ? "active" : ""}`}
                  onClick={() => sendMessage()}
                  disabled={!inputValue.trim() && !attachedFile}
                  title="Send message"
                >
                  <FiSend size={16} />
                </button>
              </div>

              {/* Footer */}
              <div className="sc-chatbot-footer">
                Powered by <strong>SmartCare AI</strong> • Press Enter to send
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
};

export default ChatBot;
