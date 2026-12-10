import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { CameraView, useCameraPermissions } from "expo-camera";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  Loading,
  Muted,
  swal,
} from "../../components/ui";
import { DateField, TaskSelect } from "../../components/form-controls";
import { useResource } from "../../hooks/useResource";
import { text, type RecordData } from "../../core/contracts";
import { getSession } from "../../core/client";
import { enabled, loadPractitioners } from "../../services/ipd-admission";
import * as apiExt from "../../services/ipd-extended";
import * as registration from "../../services/patient-registration";
import { useIpdAction } from "./panel-kit";
import { colors as c, fonts, radius } from "../../theme";

const relativeLabels: Record<number, string> = {
  0: "Relative Name",
  1: "Father Name",
  2: "Mother Name",
  3: "Husband Name",
  4: "Wife Name",
  5: "Brother Name",
  6: "Sister Name",
  7: "Other Relative Name",
};

// Document format metadata matching AddPatient.js
const DOCUMENT_FORMATS: Record<
  string,
  { maxLength: number; pattern: RegExp; hint: string; numericOnly?: boolean }
> = {
  Aadhaar: {
    maxLength: 12,
    pattern: /^\d{12}$/,
    hint: "12 digits (e.g. 123456789012)",
    numericOnly: true,
  },
  PAN: {
    maxLength: 10,
    pattern: /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
    hint: "10 characters (e.g. ABCDE1234F)",
  },
  "Voter ID": {
    maxLength: 10,
    pattern: /^[A-Z]{3}\d{7}$/,
    hint: "10 characters (e.g. ABC1234567)",
  },
  "Driving License": {
    maxLength: 16,
    pattern: /^[A-Z0-9\s]{8,16}$/,
    hint: "e.g. MH02 2024 0123456",
  },
  Passport: {
    maxLength: 8,
    pattern: /^[A-Z]{1}[0-9]{7}$/,
    hint: "8 characters (e.g. A1234567)",
  },
};

export function PatientRegistration({
  onSelected,
  onCancel,
  onLookup,
  workflowLabel = "IPD admission",
}: {
  onSelected: (patient: RecordData) => void;
  onCancel: () => void;
  onLookup: (mobile: string) => void;
  workflowLabel?: string;
}) {
  const [v, setV] = useState<Record<string, string>>({
    ageMode: "dob",
    payee: "Self",
    patientType: "nonCovidPatient",
    hospitalBorn: "0",
    sharedMobile: "0",
    mlc: "0",
    employeeType: "0",
    employeeRelationType: "0",
    selectRelative: "0",
    referenceType: "",
    gender: "Male",
    countryCode: "91",
  });

  const [ageMode, setAgeMode] = useState<"dob" | "age">("dob");
  // Validation errors map
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  // Two-way sync: Age breakdown
  const [ageYears, setAgeYears] = useState("");
  const [ageMonths, setAgeMonths] = useState("");
  const [ageDays, setAgeDays] = useState("");

  // Profile Image (base64 data URL)
  const [profileImage, setProfileImage] = useState<string>("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"front" | "back">("front");
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  // Added Documents (ID Proofs) & Attached File
  const [docType, setDocType] = useState("Aadhaar");
  const [docNumber, setDocNumber] = useState("");
  const [docError, setDocError] = useState("");
  const [attachedDocFile, setAttachedDocFile] = useState<{
    name: string;
    size: number;
    dataUrl: string;
  } | null>(null);

  const [addedDocs, setAddedDocs] = useState<
    {
      id: string;
      type: string;
      number: string;
      file?: { name: string; dataUrl: string };
    }[]
  >([]);

  const [confirmed, setConfirmed] = useState(false);
  const [registeredPatient, setRegisteredPatient] = useState<RecordData | null>(null);
  const masters = useResource(registration.loadRegistrationMasters);
  const practitioners = useResource(loadPractitioners);
  const specializations = useResource(apiExt.loadSpecializations);
  const m = masters.data;
  const action = useIpdAction();

  const defaultCountry = m?.countries.find(
    (row) =>
      text(row, "name") ===
      (getSession()?.zoneId === "Asia/Yangon" ? "Myanmar" : "India"),
  );
  const preferredLocation =
    m?.locations.find((row) => text(row, "id") === getSession()?.branchId) ||
    (m?.locations.length === 1 ? m.locations[0] : undefined);

  const countryOptions = (m?.countries || []).map((row) => ({
    value: text(row, "name"),
    label: text(row, "name"),
  }));

  const countryName =
    v.country || (defaultCountry ? text(defaultCountry, "name") : "India");
  const selectedCountryObj = (m?.countries || []).find(
    (c) => text(c, "name") === countryName,
  );
  const stateOptions = (m?.states || [])
    .filter(
      (row) =>
        !text(row, "countryid", "countryId") ||
        text(row, "countryid", "countryId") ===
          text(selectedCountryObj || {}, "id"),
    )
    .map((s) => ({ value: String(s.id), label: text(s, "name") }));

  const defaultState =
    stateOptions.find((s) => /maharashtra/i.test(s.label)) ||
    (stateOptions.length > 0 ? stateOptions[0] : undefined);
  const resolvedStateId = v.stateId || (defaultState ? defaultState.value : "");

  const cityOptions = (m?.cities || [])
    .filter((row) => text(row, "stateid", "stateId") === resolvedStateId)
    .map((c) => ({
      value: String(c.id),
      label: text(c, "city", "name"),
    }));

  const resolvedCityId =
    v.cityId || (cityOptions.length === 1 ? cityOptions[0].value : "");

  const values: Record<string, string> = {
    country: countryName,
    locationId: preferredLocation ? text(preferredLocation, "id") : "",
    ...v,
    stateId: resolvedStateId,
    cityId: resolvedCityId,
  };

  const updateField = (key: string, val: string) => {
    setV((prev) => {
      const next = { ...prev, [key]: val };
      if (key === "country" && val !== prev.country) {
        next.stateId = "";
        next.cityId = "";
      } else if (key === "stateId" && val !== prev.stateId) {
        next.cityId = "";
      }
      if (key === "thirdPartyTypeId" && val !== prev.thirdPartyTypeId) {
        next.thirdPartyId = "";
      }
      return next;
    });
    // Clear error for this field
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // Two-way DOB & Age calculation logic matching AddPatient.js (getAgeByDob & getDOB)
  const handleDobChange = (dobString: string) => {
    updateField("dob", dobString);
    if (!dobString || dobString.length < 10) {
      setAgeYears("");
      setAgeMonths("");
      setAgeDays("");
      return;
    }
    const dob = new Date(dobString);
    const today = new Date();
    if (isNaN(dob.getTime()) || dob > today) {
      setErrors((prev) => ({
        ...prev,
        dob: "Date of birth cannot be in the future.",
      }));
      setAgeYears("");
      setAgeMonths("");
      setAgeDays("");
      return;
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next.dob;
      return next;
    });

    let y = today.getFullYear() - dob.getFullYear();
    let mth = today.getMonth() - dob.getMonth();
    let d = today.getDate() - dob.getDate();
    if (d < 0) {
      mth--;
      d += new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    }
    if (mth < 0) {
      y--;
      mth += 12;
    }
    setAgeYears(String(Math.max(0, y)));
    setAgeMonths(String(Math.max(0, mth)));
    setAgeDays(String(Math.max(0, d)));
    updateField("ageYears", String(Math.max(0, y)));
  };

  const handleAgeChange = (yVal: string, mVal: string, dVal: string) => {
    setAgeYears(yVal);
    setAgeMonths(mVal);
    setAgeDays(dVal);
    updateField("ageYears", yVal);

    const numY = parseInt(yVal, 10) || 0;
    const numM = parseInt(mVal, 10) || 0;
    const numD = parseInt(dVal, 10) || 0;
    if (!yVal && !mVal && !dVal) return;

    if (numY > 150) {
      setErrors((prev) => ({
        ...prev,
        dob: "Age cannot exceed 150 years.",
      }));
      return;
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next.dob;
      return next;
    });

    const targetDate = new Date();
    targetDate.setFullYear(targetDate.getFullYear() - numY);
    targetDate.setMonth(targetDate.getMonth() - numM);
    targetDate.setDate(targetDate.getDate() - numD);

    const calculatedDob =
      targetDate.getFullYear() +
      "-" +
      String(targetDate.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(targetDate.getDate()).padStart(2, "0");
    updateField("dob", calculatedDob);
  };

  // Practitioner & Speciality linked logic matching AddPatient.js (PractitionerListValue / setSpecialityListValue)
  const handlePractitionerChange = (docId: string) => {
    updateField("practitionerId", docId);
    if (!docId) return;
    const doc = (practitioners.data || []).find(
      (p) => String(p.id) === String(docId),
    );
    if (doc) {
      const specName = text(doc, "specialization_name", "specialization");
      const matchedSpec = (specializations.data || []).find(
        (s) => text(s, "name") === specName,
      );
      if (matchedSpec) {
        updateField("specialityId", String(matchedSpec.id));
      }
    }
  };

  const handleSpecialityChange = (specId: string) => {
    updateField("specialityId", specId);
  };

  // Mobile number duplicate patient check
  const mobile = (values.mobile || "").trim();
  const duplicate = useResource(
    useCallback(
      async () => ({
        mobile,
        items: /^\d{7,14}$/.test(mobile)
          ? await registration.findPatientsByMobile(mobile)
          : [],
      }),
      [mobile],
    ),
  );
  const existingPatients =
    duplicate.data?.mobile === mobile ? duplicate.data.items : [];

  // Auto-fill logic matching AddPatient.js (handleAutoFill)
  const handleAutoFill = (primaryPatient?: RecordData) => {
    const mainPatient =
      primaryPatient ||
      existingPatients.find(
        (p) => text(p, "mainStatus") === "Main" || text(p, "status") === "Main",
      ) ||
      existingPatients[0];
    if (!mainPatient) return;

    const patientStateName = text(mainPatient, "county", "state");
    const matchedState = (m?.states || []).find(
      (s) =>
        text(s, "name").toUpperCase() === (patientStateName || "").toUpperCase(),
    );
    const patientCityName = text(mainPatient, "town", "city");
    const matchedCity = (m?.cities || []).find(
      (c) =>
        text(c, "city", "name").toUpperCase() ===
        (patientCityName || "").toUpperCase(),
    );

    setV((prev) => ({
      ...prev,
      stateId: matchedState ? String(matchedState.id) : prev.stateId,
      cityId: matchedCity ? String(matchedCity.id) : prev.cityId,
      address: text(mainPatient, "address") || prev.address || "",
      payee: text(mainPatient, "whopay") || prev.payee || "Self",
      postcode: text(mainPatient, "postcode", "pincode") || prev.postcode || "",
    }));
  };

  const showNotice = (message: string, title = "Validation") => {
    if (Platform.OS === "web") {
      alert(message);
    } else {
      Alert.alert(title, message);
    }
  };

  // File picker helper for profile photo or document
  const pickFile = async (type: "image" | "document") => {
    try {
      const Picker = await import("expo-document-picker");
      const result = await Picker.getDocumentAsync({
        type:
          type === "image"
            ? ["image/jpeg", "image/png", "image/jpg"]
            : ["application/pdf", "image/jpeg", "image/png", "image/jpg"],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || !result.assets.length) return;
      const asset = result.assets[0];
      const maxBytes = 2 * 1024 * 1024;
      const fileName = asset.name || "";
      const ext = fileName.split(".").pop()?.toLowerCase() || "";
      const allowedImageExts = ["jpg", "jpeg", "png"];
      const allowedDocExts = ["jpg", "jpeg", "png", "pdf"];

      if (type === "image") {
        if (ext && !allowedImageExts.includes(ext)) {
          showNotice(
            "Invalid file: Only JPG and PNG image files are allowed.",
            "Invalid File Type",
          );
          return;
        }
      } else {
        if (ext && !allowedDocExts.includes(ext)) {
          showNotice(
            "Invalid file: Only JPG, PNG and PDF files are allowed.",
            "Invalid File Type",
          );
          return;
        }
      }

      if (asset.size && asset.size > maxBytes) {
        showNotice(
          "File size exceeds 2 MB. Please upload a smaller file.",
          "File Too Large",
        );
        return;
      }

      let dataUrl = "";
      if (Platform.OS === "web") {
        if (asset.uri.startsWith("data:")) {
          dataUrl = asset.uri;
        } else if (asset.file) {
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error("Could not read the file."));
            reader.readAsDataURL(asset.file!);
          });
        }
      } else {
        const { File, Paths } = await import("expo-file-system");
        const copy = new File(asset.uri);
        try {
          dataUrl =
            "data:" +
            (asset.mimeType ||
              (type === "image" ? "image/jpeg" : "application/pdf")) +
            ";base64," +
            (await copy.base64());
        } finally {
          if (asset.uri.startsWith(Paths.cache.uri)) copy.delete();
        }
      }

      if (dataUrl && dataUrl.length > maxBytes * 1.37) {
        showNotice(
          "File size exceeds 2 MB. Please upload a smaller file.",
          "File Too Large",
        );
        return;
      }

      if (type === "image") {
        setProfileImage(dataUrl);
        updateField("patientImage", dataUrl);
      } else {
        setAttachedDocFile({
          name: asset.name,
          size: asset.size || 0,
          dataUrl,
        });
      }
    } catch (err) {
      showNotice("Error selecting file: " + (err as Error).message, "File Error");
    }
  };

  // Camera photo capture
  const openCamera = async () => {
    if (!cameraPermission?.granted) {
      const res = await requestCameraPermission();
      if (!res.granted) {
        alert("Camera permission is required to take a profile photo.");
        return;
      }
    }
    setCameraOpen(true);
  };

  const capturePhoto = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.7,
        base64: true,
      });
      if (photo?.base64) {
        const dataUrl = `data:image/jpeg;base64,${photo.base64}`;
        setProfileImage(dataUrl);
        updateField("patientImage", dataUrl);
      }
      setCameraOpen(false);
    } catch (err) {
      alert("Failed to capture photo: " + (err as Error).message);
      setCameraOpen(false);
    }
  };

  // Document validation and adding
  const validateDocNumberInput = (type: string, num: string) => {
    const meta = DOCUMENT_FORMATS[type];
    if (!meta) return "";
    if (meta.numericOnly && /\D/.test(num)) {
      return `${type} must contain only numbers.`;
    }
    if (!meta.pattern.test(num)) {
      return `Invalid ${type} format. Expected: ${meta.hint}`;
    }
    return "";
  };

  const handleAddDoc = () => {
    const cleanNum = docNumber.trim().toUpperCase();
    if (!cleanNum) {
      setDocError("Please enter document number.");
      return;
    }
    const err = validateDocNumberInput(docType, cleanNum);
    if (err) {
      setDocError(err);
      return;
    }
    setDocError("");

    const newDoc = {
      id: docType + "_" + Date.now(),
      type: docType,
      number: cleanNum,
      file: attachedDocFile
        ? { name: attachedDocFile.name, dataUrl: attachedDocFile.dataUrl }
        : undefined,
    };
    setAddedDocs((prev) => [...prev.filter((d) => d.type !== docType), newDoc]);

    if (docType.includes("Aadhaar")) {
      updateField("aadhaar", cleanNum);
      if (attachedDocFile) updateField("aadharFile", attachedDocFile.dataUrl);
    } else if (docType.includes("PAN")) {
      updateField("panNo", cleanNum);
      if (attachedDocFile) updateField("panFile", attachedDocFile.dataUrl);
    } else if (docType.includes("Voter")) {
      updateField("voterIdNo", cleanNum);
      if (attachedDocFile) updateField("voterIdFile", attachedDocFile.dataUrl);
    } else if (docType.includes("Driving") || docType.includes("DL")) {
      updateField("drivingLicenseNo", cleanNum);
      if (attachedDocFile)
        updateField("drivingLicenseFile", attachedDocFile.dataUrl);
    } else if (docType.includes("Passport")) {
      updateField("passportNo", cleanNum);
      if (attachedDocFile) updateField("passportFile", attachedDocFile.dataUrl);
    }

    setDocNumber("");
    setAttachedDocFile(null);
  };

  const handleRemoveDoc = (id: string, type: string) => {
    setAddedDocs((prev) => prev.filter((d) => d.id !== id));
    if (type.includes("Aadhaar")) {
      updateField("aadhaar", "");
      updateField("aadharFile", "");
    } else if (type.includes("PAN")) {
      updateField("panNo", "");
      updateField("panFile", "");
    } else if (type.includes("Voter")) {
      updateField("voterIdNo", "");
      updateField("voterIdFile", "");
    } else if (type.includes("Driving") || type.includes("DL")) {
      updateField("drivingLicenseNo", "");
      updateField("drivingLicenseFile", "");
    } else if (type.includes("Passport")) {
      updateField("passportNo", "");
      updateField("passportFile", "");
    }
  };

  // Filtered dropdown lists

  const locationOptions = (m?.locations || []).map((l) => ({
    value: String(l.id),
    label: text(l, "fullname", "name"),
  }));

  const initialOptions = (m?.initials || []).map((i) => ({
    value: text(i, "name", "initial", "title"),
    label: text(i, "name", "initial", "title"),
  }));

  const practitionerOptions = (practitioners.data || []).map((p) => ({
    value: String(p.id),
    label: text(p, "practitionername"),
    detail: text(p, "specialization_name"),
  }));

  const specialityOptions = (specializations.data || []).map((s) => ({
    value: String(s.id),
    label: text(s, "name"),
  }));

  const referralOptions = (m?.references || []).map((r) => ({
    value: String(r.id),
    label: text(r, "name", "doctorname"),
  }));

  const thirdPartyTypeOptions = (m?.thirdPartyTypes || []).map((t) => ({
    value: String(t.id),
    label: text(t, "name"),
  }));

  const thirdPartyOptions = (m?.thirdParties || [])
    .filter((tp) => text(tp, "third_party_type_id") === values.thirdPartyTypeId)
    .map((tp) => ({
      value: String(tp.third_party_id || tp.id),
      label: text(tp, "company_name", "name"),
    }));

  const relNum = Number(values.selectRelative || 0);
  const dynamicRelativeLabel = relativeLabels[relNum] || "Relative Name";

  // Validate all fields before saving
  const validateForm = () => {
    const errs: Record<string, string> = {};
    const fn = (values.firstName || "").trim();
    const ln = (values.lastName || "").trim();
    if (!fn) errs.firstName = "First name is required.";
    else if (!/^[A-Za-z\s]+$/.test(fn))
      errs.firstName = "First name can only contain letters.";

    if (!ln) errs.lastName = "Last name is required.";
    else if (!/^[A-Za-z\s]+$/.test(ln))
      errs.lastName = "Last name can only contain letters.";

    if (!values.dob && !values.ageYears) {
      errs.dob = "Date of birth or age is required.";
    }

    const mob = (values.mobile || "").trim();
    if (!mob) errs.mobile = "Mobile number is required.";
    else if (values.country === "India") {
      if (!/^[6-9]\d{9}$/.test(mob)) {
        errs.mobile =
          "Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.";
      }
    } else if (!/^\d{7,14}$/.test(mob)) {
      errs.mobile = "Please enter a valid mobile number (7-14 digits).";
    }

    if (!values.gender) errs.gender = "Gender is required.";
    if (!(values.address || "").trim()) errs.address = "Address is required.";
    if (!values.country) errs.country = "Country is required.";
    if (!values.stateId) errs.stateId = "State is required.";
    if (!enabled(m?.settings.access.sclyte_city_notmandatory) && !values.cityId) {
      errs.cityId = "City / Township is required.";
    }

    if (
      enabled(m?.settings.access.sclyte_mandatory_pincode) &&
      !(values.postcode || "").trim()
    ) {
      errs.postcode = "Post code is required by this hospital.";
    } else if (
      values.postcode &&
      values.country === "India" &&
      !/^\d{6}$/.test(values.postcode)
    ) {
      errs.postcode = "Post code must be a 6-digit number.";
    }

    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
      errs.email = "Please enter a valid email address.";
    }

    if (values.employeeType === "Dependent" && values.employeeRelationType === "0") {
      errs.employeeRelationType = "Please select relation type for dependent.";
    }

    if (values.payee === "Third Party") {
      if (!values.thirdPartyTypeId)
        errs.thirdPartyTypeId = "Please select third-party type.";
      if (!values.thirdPartyId)
        errs.thirdPartyId = "Please select third-party company.";
    }

    setErrors(errs);
    return errs;
  };

  const save = async () => {
    const errs = validateForm();
    if (Object.keys(errs).length > 0) {
      const messages = Object.values(errs);
      const msg =
        "Please complete required fields: " +
        messages.slice(0, 3).join(", ") +
        (messages.length > 3 ? "..." : "");
      setFormError(msg);
      swal.warning("Incomplete Form", msg);
      return;
    }
    setFormError("");

    try {
      const finalValues = {
        ...values,
        relation: values.selectRelative || "0",
        relationName: values.relationName || "",
        relativeName: values.relationName || values.relativeName || "",
        patientImage: profileImage,
      };
      const result = await registration.registerPatient(finalValues);
      if (result.patient) {
        setRegisteredPatient(result.patient);
        onSelected(result.patient);
      }
      setConfirmed(true);
      swal.success(
        "Registered Successfully",
        `Patient record has been saved. ${result.patient?.uhid ? `UHID: ${result.patient.uhid}` : ""}`,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to register patient.";
      setFormError(msg);
      swal.error("Registration Failed", msg);
    }
  };

  if (confirmed) {
    return (
      <Card>
        <View style={s.confirmedCard}>
          <View style={s.confirmedIcon}>
            <Ionicons name="checkmark-circle" size={48} color={c.success} />
          </View>
          <Text style={s.confirmedTitle}>Patient Registered Successfully!</Text>
          <Muted>
            The patient record has been saved. Continue with {workflowLabel}.
          </Muted>
          <View style={{ marginTop: 18, width: "100%" }}>
            <Button
              title={`Continue to ${workflowLabel}`}
              onPress={() => {
                if (registeredPatient) {
                  onSelected(registeredPatient);
                } else {
                  onLookup(mobile);
                }
              }}
            />
          </View>
        </View>
      </Card>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      {/* Camera Live Modal */}
      <Modal visible={cameraOpen} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: "#000000" }}>
          <View style={s.cameraHeader}>
            <Text style={s.cameraTitle}>Take Profile Photo</Text>
            <Pressable onPress={() => setCameraOpen(false)} style={{ padding: 8 }}>
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </Pressable>
          </View>

          <CameraView
            ref={cameraRef}
            style={{ flex: 1 }}
            facing={cameraFacing}
            mode="picture"
          />

          <View style={s.cameraControls}>
            <Pressable
              style={s.cameraFlipBtn}
              onPress={() =>
                setCameraFacing((cur) => (cur === "back" ? "front" : "back"))
              }
            >
              <Ionicons name="camera-reverse-outline" size={26} color="#FFFFFF" />
            </Pressable>

            <Pressable style={s.cameraCaptureBtn} onPress={capturePhoto}>
              <View style={s.cameraCaptureInner} />
            </Pressable>

            <View style={{ width: 44 }} />
          </View>
        </SafeAreaView>
      </Modal>

      {onCancel ? (
        <View style={s.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back to search"
            onPress={onCancel}
            style={s.topBarBackBtn}
            hitSlop={10}
          >
            <Ionicons name="arrow-back" size={22} color={c.primary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={s.topBarTitle}>New Patient Registration</Text>
            <Text style={s.topBarSubtitle}>Fill details to register patient for admission</Text>
          </View>
        </View>
      ) : null}

      <ErrorNotice message={masters.error} />
      {masters.loading ? <Loading /> : null}

      {/* 1. Card: Patient Information */}
      <Card>
        <View style={s.sectionHeader}>
          <Ionicons name="person-outline" size={18} color={c.primary} />
          <Text style={s.sectionTitle}>Patient Information</Text>
        </View>

        {/* Title / Initial */}
        <TaskSelect
          label="Select Title"
          value={values.title || ""}
          options={initialOptions}
          onChange={(val) => updateField("title", val)}
        />

        {/* First Name */}
        <Field
          label="First Name"
          placeholder="Enter first name"
          value={values.firstName || ""}
          onChangeText={(val) =>
            updateField("firstName", val.replace(/[0-9]/g, "").toUpperCase())
          }
          autoCapitalize="characters"
          required
        />
        {errors.firstName ? (
          <Text style={s.fieldError}>{errors.firstName}</Text>
        ) : null}

        {/* Middle Name */}
        <Field
          label="Middle Name"
          placeholder="Enter middle name"
          value={values.middleName || ""}
          onChangeText={(val) =>
            updateField("middleName", val.replace(/[0-9]/g, "").toUpperCase())
          }
          autoCapitalize="characters"
        />

        {/* Last Name */}
        <Field
          label="Last Name"
          placeholder="Enter last name"
          value={values.lastName || ""}
          onChangeText={(val) =>
            updateField("lastName", val.replace(/[0-9]/g, "").toUpperCase())
          }
          autoCapitalize="characters"
          required
        />
        {errors.lastName ? (
          <Text style={s.fieldError}>{errors.lastName}</Text>
        ) : null}

        {/* Date of Birth or Age Selector (matching web AddPatient.js) */}
        <TaskSelect
          label="Date of birth or age"
          value={ageMode}
          options={[
            { value: "dob", label: "Date of birth" },
            { value: "age", label: "Age" },
          ]}
          onChange={(val) => {
            setAgeMode(val as "dob" | "age");
            updateField("ageMode", val);
          }}
        />

        {ageMode === "dob" ? (
          <View style={{ marginBottom: 12 }}>
            <DateField
              label="Date of birth"
              value={values.dob || ""}
              onChange={(date) => handleDobChange(date)}
              outputFormat="iso"
              required
            />
            {errors.dob ? <Text style={s.fieldError}>{errors.dob}</Text> : null}
            {ageYears ? (
              <Text style={s.ageCalculatedHint}>
                Calculated Age: {ageYears} Y {ageMonths ? `${ageMonths} M ` : ""}{ageDays ? `${ageDays} D` : ""}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={s.dobCard}>
            <Text style={s.ageInputLabel}>Age (Years / Months / Days) *</Text>
            <View style={s.ageInputsRow}>
              <View style={{ flex: 1 }}>
                <TextInput
                  style={[s.ageTextInput, errors.dob ? s.inputErrorBorder : null]}
                  placeholder="Years *"
                  value={ageYears}
                  onChangeText={(y) => handleAgeChange(y, ageMonths, ageDays)}
                  keyboardType="numeric"
                  maxLength={3}
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextInput
                  style={s.ageTextInput}
                  placeholder="Months"
                  value={ageMonths}
                  onChangeText={(mth) => handleAgeChange(ageYears, mth, ageDays)}
                  keyboardType="numeric"
                  maxLength={2}
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextInput
                  style={s.ageTextInput}
                  placeholder="Days"
                  value={ageDays}
                  onChangeText={(d) => handleAgeChange(ageYears, ageMonths, d)}
                  keyboardType="numeric"
                  maxLength={2}
                />
              </View>
            </View>
            {errors.dob ? <Text style={s.fieldError}>{errors.dob}</Text> : null}
            {values.dob ? (
              <Text style={s.ageCalculatedHint}>
                Calculated DOB: {values.dob}
              </Text>
            ) : null}
          </View>
        )}

        {/* Gender */}
        <TaskSelect
          label="Select Gender"
          value={values.gender || "Male"}
          options={[
            { value: "Male", label: "Male" },
            { value: "Female", label: "Female" },
            { value: "Other", label: "Other" },
          ]}
          onChange={(val) => updateField("gender", val)}
          required
        />
        {errors.gender ? (
          <Text style={s.fieldError}>{errors.gender}</Text>
        ) : null}

        {/* Marital Status */}
        <TaskSelect
          label="Marital Status"
          value={values.maritalStatus || "Single"}
          options={[
            { value: "Single", label: "Single" },
            { value: "Married", label: "Married" },
            { value: "Divorced", label: "Divorced" },
            { value: "Separated", label: "Separated" },
          ]}
          onChange={(val) => updateField("maritalStatus", val)}
        />
      </Card>

      {/* 2. Card: Contact & Registered Patient Check */}
      <Card>
        <View style={s.sectionHeader}>
          <Ionicons name="call-outline" size={18} color={c.primary} />
          <Text style={s.sectionTitle}>Contact & Patient Verification</Text>
        </View>

        <View style={s.mobileRow}>
          <View style={s.mobileCodeWrap}>
            <TaskSelect
              label="Code"
              value={values.countryCode || "91"}
              options={[
                { value: "91", label: "+91" },
                // { value: "95", label: "+95" },
              ]}
              onChange={(val) => updateField("countryCode", val)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Mobile Number"
              placeholder="10-digit mobile number"
              value={values.mobile || ""}
              onChangeText={(val) => updateField("mobile", val.replace(/\D/g, ""))}
              keyboardType="phone-pad"
              maxLength={14}
              required
            />
          </View>
        </View>
        {errors.mobile ? <Text style={s.fieldError}>{errors.mobile}</Text> : null}

        {duplicate.loading ? (
          <View style={s.inlineNotice}>
            <ActivityIndicator size="small" color={c.primary} />
            <Text style={s.inlineNoticeText}>Checking registered records...</Text>
          </View>
        ) : null}

        {/* Registered Patients with same mobile (Matching AddPatient.js) */}
        {existingPatients.length > 0 ? (
          <View style={s.duplicateBox}>
            <View style={s.duplicateHeader}>
              <Ionicons name="people-circle" size={18} color={c.primary} />
              <Text style={s.duplicateHeaderText}>
                Registered patients with {mobile} ({existingPatients.length})
              </Text>
            </View>

            {existingPatients.map((p, idx) => {
              const pId = text(p, "patientid", "id");
              const pName = text(p, "patientname", "patient_name", "patientName");
              const uhid = text(p, "uhid");
              const isMain =
                text(p, "mainStatus") === "Main" || text(p, "status") === "Main";
              return (
                <View key={pId || idx} style={s.patientRowItem}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={s.patientRowName}>{pName || "Patient"}</Text>
                      <View
                        style={[
                          s.statusBadge,
                          { backgroundColor: isMain ? c.soft : "#F3F4F6" },
                        ]}
                      >
                        <Text
                          style={[
                            s.statusBadgeText,
                            { color: isMain ? c.primary : c.muted },
                          ]}
                        >
                          {isMain ? "Primary" : "Secondary"}
                        </Text>
                      </View>
                    </View>
                    <Text style={s.patientRowSub}>
                      UHID: {uhid || "—"}
                    </Text>
                  </View>

                  <Pressable
                    style={s.autoFillBtn}
                    onPress={() => handleAutoFill(p)}
                  >
                    <Ionicons name="refresh-outline" size={13} color="#FFFFFF" />
                    <Text style={s.autoFillBtnText}>Auto-fill</Text>
                  </Pressable>
                </View>
              );
            })}

            {/* Shared Mobile Selector */}
            <View style={s.sharedMobileRow}>
              <Text style={s.sharedMobileLabel}>
                Is this a different family member using the same mobile?
              </Text>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
                <Pressable
                  style={[
                    s.pillOption,
                    values.sharedMobile === "1" && s.pillOptionSelected,
                  ]}
                  onPress={() => updateField("sharedMobile", "1")}
                >
                  <Text
                    style={[
                      s.pillOptionText,
                      values.sharedMobile === "1" && s.pillOptionTextSelected,
                    ]}
                  >
                    Yes, different person
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    s.pillOption,
                    values.sharedMobile !== "1" && s.pillOptionSelected,
                  ]}
                  onPress={() => updateField("sharedMobile", "0")}
                >
                  <Text
                    style={[
                      s.pillOptionText,
                      values.sharedMobile !== "1" && s.pillOptionTextSelected,
                    ]}
                  >
                    No, use existing
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        <Field
          label="Work Number"
          placeholder="Enter work / alternate number"
          value={values.workMobile || ""}
          onChangeText={(val) =>
            updateField("workMobile", val.replace(/\D/g, ""))
          }
          keyboardType="phone-pad"
        />

        {/* Relatives Selection */}
        <TaskSelect
          label="Relatives"
          value={values.selectRelative || "0"}
          options={[
            { value: "0", label: "Select Relation" },
            { value: "1", label: "Father" },
            { value: "2", label: "Mother" },
            { value: "3", label: "Husband" },
            { value: "4", label: "Wife" },
            { value: "5", label: "Brother" },
            { value: "6", label: "Sister" },
            { value: "7", label: "Other" },
          ]}
          onChange={(val) => updateField("selectRelative", val)}
        />

        {relNum > 0 ? (
          <Field
            label={dynamicRelativeLabel}
            placeholder={`Enter ${dynamicRelativeLabel}`}
            value={values.relationName || ""}
            onChangeText={(val) =>
              updateField("relationName", val.toUpperCase())
            }
            autoCapitalize="characters"
          />
        ) : null}

        <Field
          label="Mother Name"
          placeholder="Enter mother name"
          value={values.motherName || ""}
          onChangeText={(val) =>
            updateField("motherName", val.replace(/[0-9]/g, "").toUpperCase())
          }
          autoCapitalize="characters"
        />
      </Card>

      {/* 3. Card: Address Details */}
      <Card>
        <View style={s.sectionHeader}>
          <Ionicons name="location-outline" size={18} color={c.primary} />
          <Text style={s.sectionTitle}>Address Details</Text>
        </View>

        <Field
          label="Address"
          placeholder="House / street / locality"
          value={values.address || ""}
          onChangeText={(val) => updateField("address", val.toUpperCase())}
          multiline
          required
        />
        {errors.address ? (
          <Text style={s.fieldError}>{errors.address}</Text>
        ) : null}

        <TaskSelect
          label="Country"
          value={values.country || "India"}
          options={countryOptions}
          onChange={(val) => updateField("country", val)}
          required
        />
        {errors.country ? (
          <Text style={s.fieldError}>{errors.country}</Text>
        ) : null}

        <TaskSelect
          label="State"
          value={values.stateId || ""}
          options={stateOptions}
          onChange={(val) => updateField("stateId", val)}
          required
        />
        {errors.stateId ? (
          <Text style={s.fieldError}>{errors.stateId}</Text>
        ) : null}

        <TaskSelect
          label="City / Township"
          value={values.cityId || ""}
          options={cityOptions}
          onChange={(val) => updateField("cityId", val)}
          required={!enabled(m?.settings.access.sclyte_city_notmandatory)}
        />
        {errors.cityId ? <Text style={s.fieldError}>{errors.cityId}</Text> : null}

        <Field
          label="Post Code"
          placeholder="Enter 6-digit postal code"
          value={values.postcode || ""}
          onChangeText={(val) =>
            updateField("postcode", val.replace(/\D/g, ""))
          }
          keyboardType="numeric"
          maxLength={6}
          required={enabled(m?.settings.access.sclyte_mandatory_pincode)}
        />
        {errors.postcode ? (
          <Text style={s.fieldError}>{errors.postcode}</Text>
        ) : null}

        <Field
          label="Email Address"
          placeholder="Enter email address"
          value={values.email || ""}
          onChangeText={(val) => updateField("email", val.trim())}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        {errors.email ? <Text style={s.fieldError}>{errors.email}</Text> : null}
      </Card>

      {/* 4. Card: Registration & Hospital Details */}
      <Card>
        <View style={s.sectionHeader}>
          <Ionicons name="business-outline" size={18} color={c.primary} />
          <Text style={s.sectionTitle}>Registration & Hospital Details</Text>
        </View>

        <TaskSelect
          label="Registration Location"
          value={values.locationId}
          options={locationOptions}
          onChange={(val) => updateField("locationId", val)}
          required
        />

        <Field
          label="ABHA Number"
          placeholder="Enter 14-digit ABHA Number"
          value={values.abhaNumber || ""}
          onChangeText={(val) => updateField("abhaNumber", val.toUpperCase())}
          autoCapitalize="characters"
        />

        <TaskSelect
          label="Practitioner (Doctor)"
          value={values.practitionerId || ""}
          options={practitionerOptions}
          onChange={handlePractitionerChange}
        />

        <TaskSelect
          label="Speciality"
          value={values.specialityId || ""}
          options={specialityOptions}
          onChange={handleSpecialityChange}
        />

        <TaskSelect
          label="Referred By Doctor"
          value={values.referralId || ""}
          options={referralOptions}
          onChange={(val) => updateField("referralId", val)}
        />

        {/* Birth Time */}
        <Field
          label="Birth Time"
          placeholder="HH:MM"
          value={values.birthTime || ""}
          onChangeText={(val) => updateField("birthTime", val)}
        />

        {/* Birth Place */}
        <Field
          label="Birth Place"
          placeholder="Birth place"
          value={values.birthPlace || ""}
          onChangeText={(val) =>
            updateField("birthPlace", val.toUpperCase())
          }
          autoCapitalize="characters"
        />

        {/* Employee Status */}
        <TaskSelect
          label="Employee Status"
          value={values.employeeType || "0"}
          options={[
            { value: "0", label: "Select Employee Status" },
            { value: "Serving", label: "Serving" },
            { value: "Dependent", label: "Dependent" },
            { value: "Retired", label: "Retired" },
            { value: "Contracted", label: "Contracted" },
            { value: "Clinic", label: "Clinic" },
          ]}
          onChange={(val) => updateField("employeeType", val)}
        />

        {values.employeeType === "Dependent" ? (
          <>
            <TaskSelect
              label="Employee Relation Type"
              value={values.employeeRelationType || "0"}
              options={[
                { value: "0", label: "Select Relation" },
                { value: "Mother", label: "Mother" },
                { value: "Father", label: "Father" },
                { value: "Wife", label: "Wife" },
                { value: "Husband", label: "Husband" },
                { value: "Daughter", label: "Daughter" },
                { value: "Son", label: "Son" },
              ]}
              onChange={(val) => updateField("employeeRelationType", val)}
              required
            />
            {errors.employeeRelationType ? (
              <Text style={s.fieldError}>{errors.employeeRelationType}</Text>
            ) : null}
          </>
        ) : null}

        {/* Month For UHID */}
        {enabled(m?.settings.access.sclyte_createmanual_uhid) ? (
          <TaskSelect
            label="Month For UHID"
            value={values.uhidMonth || "01"}
            options={[
              { value: "01", label: "January" },
              { value: "02", label: "February" },
              { value: "03", label: "March" },
              { value: "04", label: "April" },
              { value: "05", label: "May" },
              { value: "06", label: "June" },
              { value: "07", label: "July" },
              { value: "08", label: "August" },
              { value: "09", label: "September" },
              { value: "10", label: "October" },
              { value: "11", label: "November" },
              { value: "12", label: "December" },
            ]}
            onChange={(val) => updateField("uhidMonth", val)}
            required
          />
        ) : null}
      </Card>

      {/* 5. Card: Reference, Billing & Patient Type */}
      <Card>
        <View style={s.sectionHeader}>
          <Ionicons name="receipt-outline" size={18} color={c.primary} />
          <Text style={s.sectionTitle}>Reference & Billing</Text>
        </View>

        <TaskSelect
          label="Reference Type"
          value={values.referenceType || ""}
          options={[
            { value: "", label: "Select Reference Type" },
            { value: "0", label: "Others" },
            { value: "1", label: "Lab" },
            { value: "2", label: "Agent" },
            { value: "3", label: "Ambulance" },
            { value: "4", label: "Doctor" },
            { value: "6", label: "Google" },
            { value: "7", label: "Relatives" },
            { value: "8", label: "Friends" },
            { value: "9", label: "Social Media" },
          ]}
          onChange={(val) => updateField("referenceType", val)}
        />

        {values.referenceType === "7" ? (
          <Field
            label="Relative Name"
            placeholder="Enter Relative Name"
            value={values.othersRefrence || ""}
            onChangeText={(val) => updateField("othersRefrence", val)}
          />
        ) : null}

        {values.referenceType === "0" ? (
          <Field
            label="Others Reference"
            placeholder="Enter Reference Details"
            value={values.othersRefrence || ""}
            onChangeText={(val) => updateField("othersRefrence", val)}
          />
        ) : null}

        {/* Payee Selection */}
        <TaskSelect
          label="Payee"
          value={values.payee || "Self"}
          options={[
            { value: "Client", label: "Self" },
            { value: "Third Party", label: "Third Party" },
          ]}
          onChange={(val) => updateField("payee", val)}
          required
        />

        {/* Third Party Fields */}
        {values.payee === "Third Party" ? (
          <>
            <TaskSelect
              label="Third Party Type"
              value={values.thirdPartyTypeId || ""}
              options={thirdPartyTypeOptions}
              onChange={(val) => updateField("thirdPartyTypeId", val)}
              required
            />
            {errors.thirdPartyTypeId ? (
              <Text style={s.fieldError}>{errors.thirdPartyTypeId}</Text>
            ) : null}

            <TaskSelect
              label="Third Party Company"
              value={values.thirdPartyId || ""}
              options={thirdPartyOptions}
              onChange={(val) => updateField("thirdPartyId", val)}
              required
            />
            {errors.thirdPartyId ? (
              <Text style={s.fieldError}>{errors.thirdPartyId}</Text>
            ) : null}

            <Field
              label="Claim Number"
              placeholder="Enter claim ID"
              value={values.claimId || ""}
              onChangeText={(val) => updateField("claimId", val)}
            />
            <Field
              label="Policy Number"
              placeholder="Enter policy number"
              value={values.policyNo || ""}
              onChangeText={(val) => updateField("policyNo", val)}
            />
            <Field
              label="Policy Holder"
              placeholder="Policy holder name"
              value={values.policyHolder || ""}
              onChangeText={(val) =>
                updateField("policyHolder", val.toUpperCase())
              }
            />
            <Field
              label="Policy Expiry Date"
              placeholder="YYYY-MM-DD"
              value={values.policyExpiryDate || ""}
              onChangeText={(val) => updateField("policyExpiryDate", val)}
            />
          </>
        ) : null}

        {/* Patient Type */}
        <TaskSelect
          label="Patient Type"
          value={values.patientType || "nonCovidPatient"}
          options={[
            { value: "nonCovidPatient", label: "Non-COVID" },
            { value: "covidPatient", label: "COVID" },
            { value: "charityPatient", label: "Charity" },
            { value: "BPL(Weaker)", label: "BPL (Weaker)" },
            { value: "BPL(Indigent)", label: "BPL (Indigent)" },
            { value: "Donor", label: "Donor" },
          ]}
          onChange={(val) => updateField("patientType", val)}
        />

        {/* Hospital Born Switch */}
        <View style={s.switchRow}>
          <Text style={s.switchLabel}>Born at this hospital</Text>
          <Switch
            value={values.hospitalBorn === "1"}
            onValueChange={(val) =>
              updateField("hospitalBorn", val ? "1" : "0")
            }
            trackColor={{ false: "#D1D5DB", true: c.soft }}
            thumbColor={values.hospitalBorn === "1" ? c.primary : "#9CA3AF"}
          />
        </View>

        {/* MLC Details */}
        <TaskSelect
          label="MLC (Medico-Legal Case)"
          value={values.mlc || "0"}
          options={[
            { value: "0", label: "NO" },
            { value: "1", label: "YES" },
          ]}
          onChange={(val) => updateField("mlc", val)}
        />

        {values.mlc === "1" ? (
          <>
            <Field
              label="MLC No."
              placeholder="Enter MLC Number"
              value={values.mlcNo || ""}
              onChangeText={(val) => updateField("mlcNo", val)}
            />
            <TaskSelect
              label="MLC Ref. Doctor"
              value={values.mlcRefDoctorId || ""}
              options={referralOptions}
              onChange={(val) => updateField("mlcRefDoctorId", val)}
            />
            <Field
              label="MLC Remarks"
              placeholder="Enter MLC Remarks"
              value={values.mlcRemark || ""}
              onChangeText={(val) => updateField("mlcRemark", val)}
              multiline
            />
          </>
        ) : null}
      </Card>

      {/* 6. Card: ID Proof & Documents */}
      <Card>
        <View style={s.sectionHeader}>
          <Ionicons name="card-outline" size={18} color={c.primary} />
          <Text style={s.sectionTitle}>ID Proof & Documents</Text>
        </View>

        <TaskSelect
          label="ID Proof Type"
          value={docType}
          options={[
            { value: "Aadhaar", label: "Aadhaar Card (12 digits)" },
            { value: "PAN", label: "PAN Card (10 chars, ABCDE1234F)" },
            { value: "Voter ID", label: "Voter ID Card" },
            { value: "Driving License", label: "Driving License" },
            { value: "Passport", label: "Passport" },
            { value: "Other", label: "Other Official ID" },
          ]}
          onChange={(newType) => {
            setDocType(newType);
            setDocError("");
          }}
        />

        <Field
          label={`${docType} Number`}
          placeholder={`Enter ${docType} number`}
          value={docNumber}
          onChangeText={(num) => {
            const clean =
              DOCUMENT_FORMATS[docType]?.numericOnly
                ? num.replace(/\D/g, "")
                : num.toUpperCase();
            setDocNumber(clean);
            if (docError) setDocError("");
          }}
          autoCapitalize="characters"
          maxLength={DOCUMENT_FORMATS[docType]?.maxLength || 20}
        />
        {docError ? <Text style={s.fieldError}>{docError}</Text> : null}

        {/* Upload Document File Button */}
        <View style={s.docUploadRow}>
          <Button
            title={attachedDocFile ? "Change Document File" : "Upload Document File"}
            icon="attach-outline"
            secondary
            onPress={() => void pickFile("document")}
          />
          {attachedDocFile ? (
            <View style={s.attachedFileBadge}>
              <Ionicons name="checkmark-circle" size={15} color={c.success} />
              <Text style={s.attachedFileName} numberOfLines={1}>
                {attachedDocFile.name}
              </Text>
              <Pressable onPress={() => setAttachedDocFile(null)} hitSlop={6}>
                <Ionicons name="close-circle" size={16} color={c.error} />
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={{ marginTop: 10 }}>
          <Button
            title="Add Document to Patient"
            icon="add-circle-outline"
            secondary
            onPress={handleAddDoc}
          />
        </View>

        {addedDocs.length > 0 ? (
          <View style={s.addedDocsContainer}>
            <Text style={s.addedDocsTitle}>Added Documents:</Text>
            <View style={s.docChipsList}>
              {addedDocs.map((doc) => (
                <View key={doc.id} style={s.docChip}>
                  <Ionicons name="document-text" size={15} color={c.primary} />
                  <Text style={s.docChipText}>
                    {doc.type}: {doc.number}
                    {doc.file ? " 📎" : ""}
                  </Text>
                  <Pressable
                    hitSlop={8}
                    onPress={() => handleRemoveDoc(doc.id, doc.type)}
                  >
                    <Ionicons name="close-circle" size={17} color={c.error} />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </Card>

      {/* 7. Card: Patient Profile Photo */}
      <Card>
        <View style={s.sectionHeader}>
          <Ionicons name="camera-outline" size={18} color={c.primary} />
          <Text style={s.sectionTitle}>Patient Photo</Text>
        </View>

        <View style={s.profileCard}>
          <View style={s.profileAvatarBox}>
            {profileImage ? (
              <Image source={{ uri: profileImage }} style={s.profileAvatarImg} />
            ) : (
              <Ionicons name="person" size={42} color={c.muted} />
            )}
          </View>

          <View style={s.profileContent}>
            <Text style={s.profileLabel}>Profile Picture</Text>
            <View style={s.photoActionsRow}>
              <Pressable
                style={({ pressed }) => [
                  s.photoActionButton,
                  pressed && { opacity: 0.8 },
                ]}
                onPress={() => void pickFile("image")}
                accessibilityRole="button"
                accessibilityLabel="Upload photo"
              >
                <Ionicons name="cloud-upload-outline" size={16} color={c.primary} />
                <Text style={s.photoActionButtonText}>Upload</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  s.photoActionButton,
                  pressed && { opacity: 0.8 },
                ]}
                onPress={() => void openCamera()}
                accessibilityRole="button"
                accessibilityLabel="Take photo with camera"
              >
                <Ionicons name="camera-outline" size={16} color={c.primary} />
                <Text style={s.photoActionButtonText}>Camera</Text>
              </Pressable>
            </View>
            {profileImage ? (
              <Pressable
                onPress={() => {
                  setProfileImage("");
                  updateField("patientImage", "");
                }}
              >
                <Text style={s.removePhotoText}>Remove photo</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Card>

      {/* Action Buttons */}
      <View style={{ gap: 10, marginTop: 4, marginBottom: 24 }}>
        {formError ? <ErrorNotice message={formError} /> : null}
        <Button
          title="Register Patient"
          disabled={action.busy || masters.loading || !!masters.error}
          onPress={() => {
            const errs = validateForm();
            if (Object.keys(errs).length > 0) {
              setErrors(errs);
              swal.error("Validation Error", "Please fill in all mandatory fields before registering.");
              return;
            }
            const pName = `${v.title ? v.title + " " : ""}${v.patientName}`.trim() || "this patient";
            swal.confirm({
              title: "Register Patient?",
              text: `Are you sure you want to register ${pName} for admission?`,
              confirmButtonText: "Yes, Register",
              cancelButtonText: "Cancel",
              onConfirm: () => {
                action.run(save).catch(() => {});
              },
            });
          }}
        />
        <Button title="Cancel" secondary onPress={onCancel} />
        {action.feedback}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: c.white,
    padding: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: c.line,
    marginBottom: 4,
  },
  topBarBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: c.line,
  },
  topBarTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
  },
  topBarSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  sectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: c.ink,
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: c.background,
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: c.line,
    marginTop: 6,
    marginBottom: 10,
  },
  profileAvatarBox: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: c.white,
    borderWidth: 2,
    borderColor: c.line,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  profileAvatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 37,
  },
  profileLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
  },
  profileContent: {
    flex: 1,
    gap: 8,
    minWidth: 0,
  },
  photoActionsRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  photoActionButton: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: c.soft,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: c.line,
  },
  photoActionButtonText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.primary,
  },
  removePhotoText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.error,
    marginTop: 2,
  },
  cameraHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#000000",
  },
  cameraTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: "#FFFFFF",
  },
  cameraControls: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 20,
    backgroundColor: "#000000",
  },
  cameraCaptureBtn: {
    width: 70,
    height: 70,
    borderRadius: 35,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraCaptureInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#FFFFFF",
  },
  cameraFlipBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  mobileRow: {
    flexDirection: "row",
    gap: 8,
  },
  mobileCodeWrap: {
    width: 84,
  },
  inlineNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginVertical: 6,
  },
  inlineNoticeText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },
  duplicateBox: {
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.control,
    padding: 12,
    marginTop: 8,
  },
  duplicateHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  duplicateHeaderText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.primary,
  },
  patientRowItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: c.white,
    padding: 10,
    borderRadius: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: c.line,
  },
  patientRowName: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  patientRowSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 10,
  },
  autoFillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  autoFillBtnText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.white,
  },
  sharedMobileRow: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  sharedMobileLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.ink,
  },
  pillOption: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  pillOptionSelected: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  pillOptionText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.primary,
  },
  pillOptionTextSelected: {
    color: c.white,
  },
  docUploadRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 4,
  },
  uploadHintText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginTop: 2,
    marginBottom: 6,
  },
  attachedFileBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.soft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    maxWidth: "100%",
  },
  attachedFileName: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.ink,
    flexShrink: 1,
  },
  addedDocsContainer: {
    marginTop: 12,
  },
  addedDocsTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.muted,
    marginBottom: 6,
  },
  docChipsList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  docChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  docChipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.ink,
  },
  dobCard: {
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.control,
    padding: 12,
    marginBottom: 14,
  },
  ageInputsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  ageInputLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.muted,
    marginBottom: 4,
  },
  ageTextInput: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
    textAlign: "center",
  },
  ageCalculatedHint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.primary,
    marginTop: 6,
  },
  inputErrorBorder: {
    borderColor: c.error,
  },
  fieldError: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.error,
    marginTop: -8,
    marginBottom: 10,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    marginTop: 4,
  },
  switchLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
  },
  confirmedCard: {
    paddingVertical: 20,
    alignItems: "center",
  },
  confirmedIcon: {
    marginBottom: 12,
  },
  confirmedTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.ink,
    marginBottom: 6,
    textAlign: "center",
  },
});
