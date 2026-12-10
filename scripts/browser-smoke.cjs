const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const baseUrl = process.env.SMARTBUDDY_SMOKE_URL || "http://127.0.0.1:4173";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function main() {
  const chrome = spawn(
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    [
      "--headless",
      "--disable-gpu",
      "--no-first-run",
      "--remote-debugging-port=9223",
      "--user-data-dir=" + path.resolve("docs/.chrome-smoke"),
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  let socket;
  try {
    let pages;
    for (let i = 0; i < 100; i++) {
      try {
        pages = await (await fetch("http://127.0.0.1:9223/json")).json();
        break;
      } catch {
        await pause(100);
      }
    }
    assert.ok(pages?.length, "Chrome debugging endpoint started");
    socket = new WebSocket(
      pages.find((page) => page.type === "page").webSocketDebuggerUrl,
    );
    await new Promise((resolve) =>
      socket.addEventListener("open", resolve, { once: true }),
    );
    let id = 0;
    const pending = new Map();
    const errors = [];
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === "Runtime.exceptionThrown")
        errors.push(message.params.exceptionDetails);
      if (
        message.method === "Runtime.consoleAPICalled" &&
        message.params.type === "error"
      )
        errors.push(message.params.args);
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
    });
    const call = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const next = ++id;
        pending.set(next, { resolve, reject });
        socket.send(JSON.stringify({ id: next, method, params }));
      });
    const evaluate = async (expression) => {
      const response = await call("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (response.exceptionDetails)
        throw new Error(JSON.stringify(response.exceptionDetails));
      return response.result.value;
    };
    await call("Page.enable");
    await call("Runtime.enable");
    await call("Emulation.setDeviceMetricsOverride", {
      width: 430,
      height: 932,
      deviceScaleFactor: 1,
      mobile: true,
    });
    async function navigate(route, expected) {
      await call("Page.navigate", { url: baseUrl + route });
      for (let i = 0; i < 100; i++) {
        if (
          String(await evaluate("document.body.innerText")).includes(expected)
        )
          return;
        await pause(100);
      }
      fs.writeFileSync(
        "docs/browser-errors.json",
        JSON.stringify(errors, null, 2),
      );
      console.log(JSON.stringify(errors));
      throw new Error(
        "Page did not render: " +
          route +
          " -> " +
          (await evaluate("document.body.innerText")),
      );
    }
    await navigate("/login", "Login to SmartBuddy");
    await evaluate("document.fonts.ready.then(() => true)");
    const metrics = await evaluate(
      "({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth })",
    );
    assert.ok(
      metrics.scrollWidth <= metrics.width,
      "Login fits the mobile viewport",
    );
    await pause(700);
    const screenshot = await call("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    fs.writeFileSync(
      "docs/login-preview.png",
      Buffer.from(screenshot.data, "base64"),
    );

    async function snapshot(filename) {
      await pause(700);
      const shot = await call("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      fs.writeFileSync("docs/" + filename, Buffer.from(shot.data, "base64"));
    }
    for (const viewport of [
      { width: 360, height: 800, mobile: true },
      { width: 1280, height: 900, mobile: false },
    ]) {
      await call("Emulation.setDeviceMetricsOverride", {
        ...viewport,
        deviceScaleFactor: 1,
      });
      await navigate("/login", "Login to SmartBuddy");
      const width = await evaluate(
        "({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth })",
      );
      assert.ok(
        width.scrollWidth <= width.width,
        "Login fits viewport " + viewport.width,
      );
      await snapshot(
        viewport.mobile
          ? "login-small-preview.png"
          : "login-desktop-preview.png",
      );
    }
    await call("Emulation.setDeviceMetricsOverride", {
      width: 430,
      height: 932,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await evaluate(
      "Array.from(document.querySelectorAll('[role=button]')).find(button => button.getAttribute('aria-label') === 'Login').click()",
    );
    await pause(200);
    assert.match(
      await evaluate("document.body.innerText"),
      /Please enter your username and password/,
    );
    await navigate("/forgot-password", "Reset your password");
    await navigate("/ipd", "SmartBuddy");
    assert.doesNotMatch(
      await evaluate("document.body.innerText"),
      /Patient overview/,
    );

    await call("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
      const original = window.fetch.bind(window);
      const clinical = { notes: [], vitals: [], batches: [] };
      const vitalMasters=[{id:1,name:'Temperature',unit:'F'},{id:2,name:'Heart Rate',unit:'bpm'},{id:3,name:'Respiratory Rate',unit:'/min'},{id:4,name:'Systolic BP',unit:'mmHg'},{id:5,name:'Diastolic BP',unit:'mmHg'},{id:6,name:'RBS',unit:'mg/dL'},{id:13,name:'SpO2',unit:'%'}];
      const intakeMasters=[{id:501,name:'Fluid',unit:'ml'},{id:502,name:'TPN',unit:'ml'},{id:503,name:'Blood/PVE 40 H Filter',unit:'ml'},{id:504,name:'Feed',unit:'ml'},{id:505,name:'Medication',unit:'ml'},{id:506,name:'Urine',unit:'ml'}];
      window.__patientSearchRequests=[];window.__registeredRecords=[{patientid:200,patientname:'Registered Patient',uhid:'REG-200',contact_number:'9000000000'}];window.__registerReject=true;window.__admitCount=0;window.__ipdWrites=[];window.__dischargeBase={patientid:'100',addmission_id:'101',discharge_id:12,final_diagnosis_list:[{id:6,name:'Synthetic diagnosis'}],hospitalcourse:'Synthetic course',untouched:'preserve',past_history_dm_check:true,past_history:'<p>Prior history</p>'};window.__dischargeSteps=[1,2,3,4].map(n=>({stepid:n,status:'0',discharge_checklist_name_array:[{discharge_check_name_id_patient:n,discharge_check_name:'Check '+n,status:'0'}]}));
      window.__speechQueue=[];
      window.__clinicalHistoryRequests=[];
      window.__auditWrites = [];
      window.__otpRequests = [];
      window.__taskWrites = [];
      window.__taskCreateReject = true;
      const today = new Date();
      const taskDay = today.getFullYear()+"-"+String(today.getMonth()+1).padStart(2,"0")+"-"+String(today.getDate()).padStart(2,"0");
      window.__taskRecords = [
        {id:1, taskName:"Review shift handover",discription:"Synthetic task for browser validation",taskCategoryId:8,taskSubCategoryId:9,categoryName:"Clinical",subCategoryName:"Ward",priority:"MEDIUM",dueDate:taskDay+"T09:00:00",status:"TODAY",comments:[]},
        {id:2,taskName:"Upcoming stock review",discription:"Synthetic upcoming task",taskCategoryId:8,categoryName:"Clinical",priority:"LOW",dueDate:"2030-10-22T09:00:00",status:"UPCOMING",assignedTo:"Nurse Mira",comments:[]},
        {id:3,taskName:"Completed checklist",discription:"Synthetic completed task",taskCategoryId:8,categoryName:"Clinical",priority:"HIGH",dueDate:taskDay+"T08:00:00",status:"COMPLETED",comments:[]}
      ];
      const taskCategories=[{id:8,name:"Clinical",isActive:true}];
      const taskSubCategories=[{id:9,name:"Ward",categoryId:8}];
      window.webkitSpeechRecognition=class extends EventTarget {
        start(){const queued=window.__speechQueue.shift()||'Synthetic dictated task text';const value=typeof queued==='string'?{final:queued}:queued;
          if(value.partial)this.partial=setTimeout(()=>this.result(value.partial,false),30);
          this.timer=setTimeout(()=>{if(value.error){const event=new Event('error');event.error=value.error;event.message='Speech permission denied';this.dispatchEvent(event);}else{this.result(value.final,true);this.dispatchEvent(new Event('end'));}},value.delay||160);
        }
        result(text,final){const result=[{transcript:text,confidence:1}];result.isFinal=final;const event=new Event('result');event.resultIndex=0;event.results=[result];this.dispatchEvent(event);}
        stop(){this.abort();}abort(){clearTimeout(this.timer);clearTimeout(this.partial);}
      };
      window.fetch = async (url, options) => {
        if (!String(url).includes('103.159.239.222') && !String(url).includes('103.177.84.241')) return original(url, options);
        const pathname=new URL(String(url)).pathname;
        if((pathname.startsWith("/billing/") && !pathname.includes("/charges/location/list") && !pathname.includes("/invoice/checkbyidpid/")) || ["save","startstop","update","complete","readmit","dischargeDashboard"].some(action=>pathname.startsWith("/ipd/discharge/"+action)) || pathname.includes("/update/ratecard/") || pathname.includes("/addstdcharges")) throw new Error("Excluded billing/discharge API called: "+pathname);
        let data;
        if (String(url).endsWith('/auth/login')) {
          const body = JSON.parse(options.body);
          if (!body.userName.startsWith('U2FsdGVkX1') || !body.password.startsWith('U2FsdGVkX1')) throw new Error('Credentials must be encrypted');
          data = { data: { token: 'browser-test-token', refreshToken: 'browser-test-refresh', userId: 'smoke-test', clinicid: 'test-clinic', subscription_remaining_days: 30, expirytime: '2027-01-01T00:00:00' } };
        } else if (String(url).endsWith('/auth/send-otp') || String(url).endsWith('/auth/verify-otp')) throw new Error('Legacy both-channel OTP must not be used');
        else if (['/sendEmailOTP', '/sendEmailOTP/verifyOTP', '/sendMobOTP', '/verifyMobOTP'].some(path => String(url).endsWith(path))) {
          const body = JSON.parse(options.body); window.__otpRequests.push({url:String(url),body,headers:options.headers});
          data = body.userOtp && body.userOtp !== '123456' ? {status_code:400,message:'Invalid OTP'} : {status_code:200};
        }
        else if (String(url).includes('/smartcaremain/passwordupdate/')) data = { status_code: 200 };
        else if (String(url).endsWith('/userinformation')) data = { data: { id:71,firstName: 'Test staff', employeeId: 'employee-test', jobTitle: 'nurse',accessinfo:{cancel_admsn:true,enable_disform_fill:true,enable_bill_clearence:true,ipd_addcharges_sclyte:true,package_access_sclyte:true,ipd_Ratecategory_sclyte:true,ipd_autocare_sclyte:true},configurationMap:{} } };
        else if (String(url).includes('/hr/employee/get/by/')) data = { data: { name: 'Test employee', employeeId: 'employee-test', jobTitle: 'nurse' } };
        else if (String(url).includes('/smartcaremain/patient/information/')) data = { data: String(url).endsWith('/400')?{patient_name:'Discharged Patient',patientid:'400',admissionid:'401',admissiondate:'2026-10-01'}:{ patient_name: 'Test Patient', patientid: '100', admissionid: '101', admissiondate: '2026-10-19' } };
        else if (String(url).endsWith('/daytodaynotes/save')) {
          const body = JSON.parse(options.body); window.__auditWrites.push({ kind: 'notes', body, headers: options.headers }); clinical.notes = [{ ...body, id: 1 }]; data = { status_code: 200 };
        } else if (String(url).endsWith('/daytodaynotes/fetch')) data = { data: clinical.notes };
        else if (String(url).endsWith('/timewise/vitals')) {
          const body = JSON.parse(options.body); window.__auditWrites.push({ kind: 'vitals', body, headers: options.headers }); clinical.vitals = body; clinical.batches.push(body); data = { status_code: 200 };
        } else if (String(url).endsWith('/fetch/vitals/100')) data = { data: clinical.vitals };
        else if (String(url).endsWith('/master/category/master/getAll')) data = {data:{list:taskCategories}};
        else if (String(url).endsWith('/master/subcategory/master/getAll')) data = {data:taskSubCategories};
        else if (String(url).endsWith('/smartcaremain/clinic/userlist')) data = {data:[{userlist:[{id:88,username:'Nurse Mira',userid:'mira'}]}]};
        else if (String(url).endsWith('/master/category/master/save')) {const body=JSON.parse(options.body);taskCategories.push({id:10,...body});window.__taskWrites.push({url:String(url),body});data={status_code:201};}
        else if (String(url).endsWith('/master/subcategory/master/save')) {const body=JSON.parse(options.body);taskSubCategories.push({id:11,name:body.subCategoryName,categoryId:body.categoryId});window.__taskWrites.push({url:String(url),body});data={status_code:201};}
        else if (String(url).endsWith('/master/task/master/save')) {
          const body=JSON.parse(options.body);window.__taskWrites.push({url:String(url),body,method:options.method});
          if(window.__taskCreateReject){window.__taskCreateReject=false;data={status_code:400,message:'Synthetic task save rejection'};}
          else {const id=4;window.__taskRecords.push({id,...body,categoryName:'Clinical',subCategoryName:'Ward',comments:[]});data={status_code:201,data:{id}};}
        }
        else if (String(url).endsWith('/master/task/master/update')) {
          const body=JSON.parse(options.body);window.__taskWrites.push({url:String(url),body,method:options.method});const task=window.__taskRecords.find(row=>row.id===body.id);
          if(!task)data={status_code:404,message:'Task not found'};
          else {Object.assign(task,body);if(body.comment)task.comments.push({id:task.comments.length+1,comment:body.comment,locationName:body.locationName,latitude:body.latitude,longitude:body.longitude,createdBy:'smoke-test'});data={status_code:200};}
        }
        else if (String(url).includes('/master/task/master/history/')) {const id=Number(String(url).split('/').at(-2));const task=window.__taskRecords.find(row=>row.id===id);data={data:{list:task?[{...task,comment:'Recorded synthetic history'}]:[]}};}
        else if (String(url).endsWith('/master/task/master/myTasks')) data={data:{list:window.__taskRecords.filter(row=>row.assignedTo==='Nurse Mira')}};
        else if (String(url).includes('/master/task/master/fetch/')) {const status=String(url).split('/').at(-1);data={data:{list:window.__taskRecords.filter(row=>row.status===status)}};}
        else if (String(url).endsWith('/ipd/common/get/vitals/2')) data={data:intakeMasters};
        else if (String(url).endsWith('/ipd/common/get/vitals')) data={data:vitalMasters};
        else if (String(url).endsWith('/ipd/patient/get/treatmentGivenSheet')) {
          const query=JSON.parse(options.body);window.__clinicalHistoryRequests.push(query);
          const masters=query.recordType===9?intakeMasters:vitalMasters;
          const rows=clinical.batches.filter(batch=>batch[0]&&batch[0].patientId===query.patientId&&batch[0].addmissionId===query.addmissionId&&batch[0].date>=query.fromDate&&batch[0].date<=query.toDate&&batch.some(item=>masters.some(master=>master.id===item.vitalMasterId))).map((batch,index)=>({id:index+1,patientId:window.__historyWrongPatient?'other':query.patientId,addmissionId:query.addmissionId,findings:[batch[0].date+' '+batch[0].time,...masters.map(master=>batch.find(item=>item.vitalMasterId===master.id)?.finding||'-')]}));
          data={status_code:200,data:{[query.recordType===9?'patientIntakeOutput':'patientVitalsDTO']:{patientVitalsHeader:masters.map(item=>item.name+' / '+item.unit),patientVitalsDTOsBody:rows}}};
        }

        else if(String(url).includes('/smartcaremain/clinic/details/clinicid/'))data={clinic_abbrivation_suffix:'T',clinic_branch_abbrivation_suffix:'B'};
        else if(String(url).includes('/smartcaremain/clinic/branchwisewardlist/'))data={wardlist:[{id:2,wardname:'General ward'},{id:3,wardname:'New ward'}]};
        else if(String(url).includes('/smartcaremain/clinic/availablebedinward/'))data={bedlist:[window.__admitCount>=2?{id:11,bedname:'E-17',active:0,isUnderMaintainance:0}:window.__admitCount===1?{id:10,bedname:'D-16',active:0,isUnderMaintainance:0}:window.__bedPatch?{id:9,bedname:'C-15',active:0,isUnderMaintainance:0}:{id:8,bedname:'B-14',active:0,isUnderMaintainance:0}]};
        else if(String(url).endsWith('/ipd/common/shiftbed')){const body=JSON.parse(options.body);window.__ipdWrites.push({kind:'bed',body});window.__bedPatch={wardid:body.wardid,wardname:body.wardname,bedid:body.bedid,bedname:body.bedname};data={status_code:200};}
        else if(String(url).endsWith('/ipd/nursingplan/categorylist'))data=[{id:1,name:'Observation'}];
        else if(String(url).includes('/ipd/nursingplan/detailslist/'))data=[{id:2,taskname:'Reposition'}];
        else if(String(url).endsWith('/smartcaremain/priscriptionmaster/datalist'))data={dosagelist:[{id:3,name:'1-1-1'}]};
        else if(String(url).endsWith('/ipd/nursingplan/save/carerequest')){window.__ipdWrites.push({kind:'nursing',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/ipd/nursingplan/save')){window.__ipdWrites.push({kind:'plan',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).includes('/ipd/nursingplan/getNotification/nursing/'))data={data:[]};
        else if(String(url).includes('/ipd/patient/getNotification/priscription/'))data={data:[]};
        else if(String(url).includes('/ipd/patient/getNotification/investigation/'))data={data:[]};
        else if(String(url).endsWith('/smartcaremain/clinic/visitingconsultantlist'))data=[{id:10,practitionername:'Dr Visitor',fees:450}];
        else if(String(url).endsWith('/ipd/visitingconsultant/fetchrequestedconsultantlist'))data=[];
        else if(String(url).endsWith('/ipd/visitingconsultant/saverequest')){window.__ipdWrites.push({kind:'consultant',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).includes('/smartcaremain/emr/allergy/getAll/'))data=[];
        else if(String(url).endsWith('/smartcaremain/emr/allergy/save')){window.__ipdWrites.push({kind:'allergy',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/ipd/patient/treatmentlog/101'))data={data:{}};
        else if(String(url).endsWith('/ipd/patient/treatmentlog')){window.__ipdWrites.push({kind:'assessment',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/smartcaremain/priscriptionmaster/medicinelist'))data=[{id:77,medicine_name:'Synthetic medicine',fullMedicineName:'TAB Synthetic medicine',type:'TAB'}];
        else if(String(url).endsWith('/ipd/prisc/location/get'))data=[{id:8,locationname:'Main pharmacy'}];
        else if(String(url).endsWith('/smartcaremain/priscription/save')){window.__ipdWrites.push({kind:'prescription',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/smartcaremain/investigation/master/testtypelist/0/0'))data={data:[{id:23,name:'CBC',reportType:1,test_type_department_id:4}]};
        else if(String(url).endsWith('/smartcaremain/investigation/master/parameterlist'))data={data:[{parameterId:50,parameterName:'Hb',normalValue:'Configured',unit:'g/dL',investigationId:23}]};
        else if(String(url).endsWith('/master/charge/investigationcharge'))data={data:300};
        else if(String(url).endsWith('/smartcaremain/investigation/savetestrequest')){window.__ipdWrites.push({kind:'investigation',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/billing/charges/chargetype/list'))data=[{id:2,name:'Services'}];
        else if(String(url).endsWith('/billing/charges/master-detail-list'))data={status_code:200,data:{list:[{id:13,name:'Test charge',amount:150,chargeTypeId:2}]}};
        else if(String(url).endsWith('/billing/charges/getallcharges'))data={status_code:200,data:[]};
        else if(String(url).endsWith('/billing/patientpackage/getPackageIfExists'))data=window.__package||{};
        else if(String(url).endsWith('/billing/charges/createnew')){window.__ipdWrites.push({kind:'charge',body:JSON.parse(options.body),headers:options.headers});data={status_code:200};}
        else if(String(url).includes('/billing/packagemaster/parentlist/'))data=[{id:5,name:'Test package',amount:1500,days:1,chargeTypeBased:false}];
        else if(String(url).includes('/billing/packagemaster/childlist/'))data=[];
        else if(String(url).endsWith('/billing/patientpackage/apply')){window.__package={id:1,...JSON.parse(options.body)};window.__ipdWrites.push({kind:'package',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).includes('/ipd/discharge/masterdata'))data={discharge_status_list:[{discharge_status_id:1,dischargeStatusName:'Discharged'}],discharge_outcome_list:[{discharge_outcome_id:1,ischarge_outcome_name:'Improved'}]};
        else if(String(url).endsWith('/ipd/discharge/patientdata'))data=window.__dischargeBase;
        else if(String(url).includes('/ipd/discharge/patientchecklist/'))data=window.__dischargeSteps;
        else if(String(url).endsWith('/ipd/discharge/save')){const body=JSON.parse(options.body);window.__dischargeBase={...window.__dischargeBase,...body};window.__ipdWrites.push({kind:'discharge-summary',body});data={status_code:200};}
        else if(String(url).endsWith('/ipd/discharge/startstop')){window.__ipdWrites.push({kind:'discharge-start',body:JSON.parse(options.body)});data={message:'SUCCESS'};}
        else if(String(url).endsWith('/ipd/discharge/update/checklist')){const body=JSON.parse(options.body);for(const item of body.discharge_check_list)for(const step of window.__dischargeSteps)for(const c of step.discharge_checklist_name_array)if(c.discharge_check_name_id_patient===item.discharge_check_name_id_patient)c.status=String(item.status);window.__ipdWrites.push({kind:'discharge-check',body});data={status_code:200};}
        else if(String(url).endsWith('/ipd/discharge/update/step/process')){const body=JSON.parse(options.body);window.__dischargeSteps.find(step=>Number(step.stepid)===body.process_number).status='1';window.__ipdWrites.push({kind:'discharge-step',body});data={status_code:200};}
        else if(String(url).endsWith('/ipd/discharge/complete')){window.__ipdWrites.push({kind:'discharge-complete',body:JSON.parse(options.body)});data={status_code:200};}
        else if (String(url).endsWith('/ipd/patient/all')){const body=JSON.parse(options.body);window.__patientSearchRequests.push({kind:'ipd',body});const list=[{ patientid: '100', admissionid: '101', patient_name: 'Test Patient', active:1,bedid:7,wardid:2,practitionerid:9,conditionid:0,dischargeId:12,age: 42, gender: 'Female', uhid: 'TEST-100', wardname: 'General ward', bedname: 'A-12', practitioner_name: 'Test consultant', diagnosis: 'Synthetic record for browser validation', admissiondate: '2026-10-19',...window.__bedPatch }];if(window.__reopened)list.push({patientid:'400',clientid:'400',admissionid:'401',patient_name:'Discharged Patient',active:1,bedid:11,bedname:'E-17',wardid:2,wardname:'General ward',practitionerid:9,practitioner_name:'Primary Doctor',conditionid:0,dischargeId:412,age:42,gender:'Female',uhid:'TEST-400',admissiondate:'2026-10-01'});data={data:list.filter(row=>!body.searchText||[row.patient_name,row.uhid,row.bedname,'9000000000'].some(v=>String(v||'').toLowerCase().includes(body.searchText.toLowerCase())))};}


        else if(String(url).endsWith('/ipd/patient/updateAdmissionForm')){window.__ipdWrites.push({kind:'admission-edit',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/smartcaremain/otbooking/departmentList'))data={data:[{departmentId:4,departmentName:'Surgical'}]};
        else if(String(url).includes('/smartcaremain/otbooking/procedurelist/'))data={data:[{procedureId:55,procedureName:'Synthetic procedure'}]};
        else if(String(url).includes('/master/otroom/list/'))data={data:[{id:3,otRoomName:'Theatre 1'}]};
        else if(String(url).includes('/smartcaremain/otbooking/surgeonlist/'))data={data:[{surgeonId:9,surgeonName:'Dr Surgeon'}]};
        else if(String(url).includes('/smartcaremain/otbooking/assistingsurgeonList/')||String(url).includes('/smartcaremain/otbooking/anesthesiaList/'))data={data:[]};
        else if(String(url).endsWith('/smartcaremain/otbooking/otavailableslots'))data={data:['10:30','11:00']};
        else if(String(url).endsWith('/smartcaremain/otbooking/checkotslot'))data={data:true};
        else if(String(url).endsWith('/smartcaremain/otbooking/bookot')){window.__ipdWrites.push({kind:'ot',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/smartcaremain/patient/uploadDocuments')){window.__ipdWrites.push({kind:'documents',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).endsWith('/ipd/mrd/getdetails'))data={data:{clientid:'100',ipdId:'101',speciality:22}};
        else if(String(url).endsWith('/ipd/mrd/create')){window.__ipdWrites.push({kind:'mrd',body:JSON.parse(options.body)});data={status_code:200};}
        else if(String(url).includes('/ipd/common/returnmedicinelist/'))data={data:[{productId:77,productName:'Synthetic medicine',returnQuantity:2,saleDetailsId:80,chargeId:13,location:1,billNo:'Synthetic'}]};
        else if(String(url).endsWith('/ipd/common/returnmedicine')){window.__ipdWrites.push({kind:'return',body:JSON.parse(options.body)});data={status_code:200};}


        else if(String(url).endsWith('/smartcaremain/patient/fetchlist')){const body=JSON.parse(options.body);window.__patientSearchRequests.push({kind:'registered',body});data=window.__registeredRecords.filter(row=>[row.patientname,row.uhid,row.contact_number].some(value=>String(value||'').toLowerCase().includes(body.searchText.toLowerCase())));}
        else if(String(url).endsWith('/smartcaremain/practitionerlist'))data={practitionerList:[{id:9,practitionername:'Primary Doctor',specializationid:22}]};
        else if(String(url).endsWith('/smartcaremain/clinic/thirdpartylist'))data={thirdpartytypelist:[],thirdpartylist:[]};
        else if(String(url).includes('/ipd/patient/isallreadyadmited/'))data=0;
        else if(String(url).endsWith('/ipd/patient/admit')){window.__ipdWrites.push({kind:'admission',body:JSON.parse(options.body)});window.__admitCount++;data=102;}


        else if(String(url).endsWith('/smartcaremain/clinic/cityStateCountryList'))data={countryList:[{id:1,name:'India'}],stateList:[{id:2,name:'Maharashtra',countryid:1}],cityList:[{id:5,city:'Pune',stateid:'2'}]};
        else if(String(url).endsWith('/smartcaremain/clinic/initiallist'))data={initial_list:[{name:'Ms.'}]};
        else if(String(url).endsWith('/billing/charges/location/list'))data=[{id:1,name:'Main hospital',abrivation:'T'}];
        else if(String(url).endsWith('/smartcaremain/refrencelist'))data={refrencelist:[],referedTypelist:[]};
        else if(String(url).includes('/smartcaremain/patient/findbymobile/')){const mobile=String(url).split('/').at(-1);const list=window.__registeredRecords.filter(row=>row.contact_number===mobile).map(row=>({...row,patientName:row.patientname}));data={count:list.length,patient_list:list};}
        else if(String(url).endsWith('/smartcaremain/patient/register')){const body=JSON.parse(options.body);window.__ipdWrites.push({kind:'registration',body});if(window.__registerReject){window.__registerReject=false;data={status_code:400,message:'Synthetic registration rejection'};}else{window.__registeredRecords.push({patientid:302,patientname:body.fullname,uhid:'REG-302',contact_number:body.mobile_number,...body});data=302;}}
        else if(String(url).includes('/ipd/patient/update/ratecard/')){window.__ipdWrites.push({kind:'rate-category',url:String(url),method:options.method});data=true;}
        else if(String(url).endsWith('/ipd/nursingplan/diagnosislist'))data=[{id:70,name:'Fall risk'}];
        else if(String(url).includes('/ipd/nursingplan/planlist/'))data=[{id:71,name:'Prevent falls'}];
        else if(String(url).includes('/ipd/nursingplan/interventionlist/'))data=[{id:72,name:'Supervised mobilization'}];


        else if(String(url).endsWith('/ipd/discharge/dischargeDashboard')){const body=JSON.parse(options.body);window.__patientSearchRequests.push({kind:'discharged',body});data=window.__reopened?[]:[{clientId:'400',addmissionId:'401',patientName:'Discharged Patient',dischargeEndDate:'2026-10-20',tretatmneEpisodeId:412}];}
        else if(String(url).endsWith('/ipd/discharge/readmit')){window.__reopened=true;window.__ipdWrites.push({kind:'readmission',body:JSON.parse(options.body)});data=1;}

        else if(String(url).endsWith('/ipd/autocare/diagnosisids/101'))data=[{id:6,name:'Synthetic diagnosis'}];
        else if(String(url).endsWith('/ipd/autocare/problemnamelist/bydiagnosisids/6'))data=[{id:8,problem_id:88,problem_name:'Synthetic problem'}];
        else if(String(url).endsWith('/ipd/autocare/details/byproblemnameid/0/8'))data=[{name:'Synthetic diagnosis',problem_id:88,problem_name:'Synthetic problem',intervention:'Synthetic intervention'}];
        else if(String(url).endsWith('/ipd/autocare/details/save')){window.__ipdWrites.push({kind:'auto-care',body:JSON.parse(options.body)});data=1;}
        else data = { data: [] };
        return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
      };
    })();`,
    });
    await navigate("/login", "Login to SmartBuddy");
    const fill = async (index, value) =>
      evaluate(
        '(() => { const input = Array.from(document.querySelectorAll("input")).filter(input => input.getClientRects().length && getComputedStyle(input).visibility !== "hidden")[' +
          index +
          ']; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ' +
          JSON.stringify(value) +
          '); input.dispatchEvent(new Event("input", { bubbles: true })); })()',
      );
    const click = async (label) =>
      evaluate(
        'Array.from(document.querySelectorAll("[role=button]")).filter(button=>button.getClientRects().length&&getComputedStyle(button).visibility!=="hidden").find(button => button.getAttribute("aria-label") === ' +
          JSON.stringify(label) +
          ").click()",
      );
    const fillLabel = async (label, value) =>
      evaluate(
        '(() => { const input=Array.from(document.querySelectorAll("input,textarea")).find(input=>input.getAttribute("aria-label")===' +
          JSON.stringify(label) +
          '&&input.getClientRects().length&&getComputedStyle(input).visibility!=="hidden"); if(!input)throw new Error("Missing visible input "+' +
          JSON.stringify(label) +
          '); const prototype=input.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,"value").set.call(input,' +
          JSON.stringify(value) +
          ');input.dispatchEvent(new Event("input",{bubbles:true}));})()',
      );
    const waitText = async (expected) => {
      for (let i = 0; i < 100; i++) {
        if (
          String(await evaluate("document.body.innerText")).includes(expected)
        )
          return;
        await pause(100);
      }
      throw new Error(
        "Expected rendered text: " +
          expected +
          ". Actual: " +
          (await evaluate("document.body.innerText")),
      );
    };
    await fill(0, "smoke-test");
    await fill(1, "test-password");
    await click("Login");
    await waitText("Choose your verification method");
    await snapshot("otp-selection-preview.png");
    assert.equal(
      await evaluate("window.__otpRequests.length"),
      0,
      "Opening OTP does not send both channels automatically",
    );
    assert.equal(
      await evaluate(
        'document.querySelector("[role=tab][aria-label=Email]").getAttribute("aria-selected")',
      ),
      "true",
    );
    await click("Send email OTP");
    await waitText("Enter a valid email address.");
    await fill(0, "bad-email");
    await click("Send email OTP");
    await waitText("Enter a valid email address.");
    assert.equal(await evaluate("window.__otpRequests.length"), 0);
    await fill(0, "audit@example.invalid");
    await click("Send email OTP");
    await waitText("We sent a code to audit@example.invalid.");
    await snapshot("otp-email-preview.png");
    assert.match(
      await evaluate("document.body.innerText"),
      /Resend code in (?:300|29\d)s/,
    );
    await fill(0, "000000");
    await waitText("Invalid OTP");
    assert.doesNotMatch(
      await evaluate("document.body.innerText"),
      /Your workspace/,
    );
    await evaluate(
      'document.querySelector("[role=tab][aria-label=Mobile]").click()',
    );
    await waitText("Send mobile OTP");
    assert.equal(
      await evaluate(
        'Array.from(document.querySelectorAll("input[aria-label^=Verification]")).filter(input=>input.getClientRects().length).length',
      ),
      0,
      "Changing channel clears the previous OTP form",
    );
    await fill(0, "12345");
    await click("Send mobile OTP");
    await waitText("Enter a valid 10-digit mobile number.");
    await fill(0, "+91 (90000) 00000");
    await click("Send mobile OTP");
    await waitText("We sent a code to 9000000000.");
    await snapshot("otp-mobile-preview.png");
    await fill(0, "12");
    await evaluate(
      "window.__otpRealNow = Date.now; Date.now = () => window.__otpRealNow() + 301000",
    );
    await pause(1100);
    await click("Resend code");
    await pause(250);
    assert.equal(
      await evaluate(
        'Array.from(document.querySelectorAll("input[aria-label^=Verification]")).find(input=>input.getClientRects().length).value',
      ),
      "",
      "Resend clears the previously entered code",
    );
    await fill(0, "123456");
    await waitText("Your workspace");
    await evaluate("Date.now = window.__otpRealNow");
    const otpCalls = await evaluate("window.__otpRequests");
    assert.equal(otpCalls.length, 5);
    assert.ok(otpCalls[0].url.endsWith("/master/ipd/notes/sendEmailOTP"));
    assert.deepEqual(otpCalls[0].body, {
      userId: "smoke-test",
      email: "audit@example.invalid",
    });
    assert.ok(
      otpCalls[1].url.endsWith("/master/ipd/notes/sendEmailOTP/verifyOTP"),
    );
    assert.deepEqual(otpCalls[1].body, {
      userId: "smoke-test",
      email: "audit@example.invalid",
      userOtp: "000000",
    });
    assert.deepEqual(otpCalls[2].body, {
      userId: "smoke-test",
      mobile: "9000000000",
    });
    assert.deepEqual(otpCalls[3].body, otpCalls[2].body);
    assert.deepEqual(otpCalls[4].body, {
      userId: "smoke-test",
      mobile: "9000000000",
      userOtp: "123456",
    });

    await snapshot("home-preview.png");
    await click("IPD patients");

    await waitText("IPD workspace");
    await waitText("Search for a patient");
    await pause(450);
    assert.equal(
      await evaluate('document.body.innerText.includes("Test Patient")'),
      false,
    );
    assert.equal(
      await evaluate(
        "window.__patientSearchRequests.filter(r=>r.kind==='ipd').length",
      ),
      0,
      "Blank IPD search must not fetch patients",
    );
    await snapshot("ipd-search-empty-preview.png");
    await fillLabel("IPD patient search", "Test");
    await waitText("Test Patient");
    await fillLabel("IPD patient search", "");
    await pause(50);
    assert.equal(
      await evaluate('document.body.innerText.includes("Test Patient")'),
      false,
    );
    await fillLabel("IPD patient search", "Test");
    await waitText("Test Patient");

    await snapshot("patients-preview.png");
    await click("View patient Test Patient");
    await waitText("UHID:");
    const fieldValue = (label) =>
      evaluate(
        'Array.from(document.querySelectorAll("input,textarea")).find(input=>input.getAttribute("aria-label")===' +
          JSON.stringify(label) +
          "&&input.getClientRects().length).value",
      );
    const confirm = async () => {
      await waitText("Confirm IPD action");
      await click("Confirm IPD action");
      await waitText("Server confirmed the update.");
    };
    const choose = async (label, current, option) => {
      for (let i = 0; i < 100; i++) {
        const ready = await evaluate(
          'Array.from(document.querySelectorAll("[role=button]")).some(el=>el.getAttribute("aria-label")===' +
            JSON.stringify(current) +
            '&&el.getAttribute("aria-disabled")!=="true"&&el.getClientRects().length)',
        );
        if (ready) break;
        await pause(100);
      }
      await click(current);
      for (let i = 0; i < 100; i++) {
        const ready = await evaluate(
          'Array.from(document.querySelectorAll("[role=button]")).some(el=>el.getAttribute("aria-label")===' +
            JSON.stringify(label + ": " + option) +
            "&&el.getClientRects().length)",
        );
        if (ready) break;
        await pause(100);
      }
      await click(label + ": " + option);
      await pause(100);
    };
    const assistantCommand = async (command, voice = false) => {
      await click("Open IPD assistant");
      await waitText("Your command");
      if (voice) {
        await evaluate(
          "window.__speechQueue.push(" + JSON.stringify(command) + ")",
        );
        await click("Speak to IPD assistant");
      } else {
        await fillLabel("Your command", command);
        await click("Review command");
      }
    };

    await assistantCommand("patient ka BP 120/80 aur pulse 72 bhar do", true);
    await waitText("Systolic BP (mmHg): 120");
    assert.equal(await evaluate("window.__auditWrites.length"), 0);
    assert.equal(
      await evaluate('document.body.innerText.includes("Dictation target")'),
      false,
    );
    await snapshot("assistant-conversation-preview.png");
    await click("Apply assistant values");
    await waitText("Record vitals");
    assert.equal(await fieldValue("Systolic BP (mmHg)"), "120");
    assert.equal(await fieldValue("Heart Rate (bpm)"), "72");
    await assistantCommand("BP 120/80 urine 300");
    await waitText("Which section should we fill first?");
    assert.equal(
      await evaluate(
        'document.body.innerText.includes("Apply assistant values")',
      ),
      false,
    );
    await click("Close");
    await assistantCommand("nursing care kholo");
    await waitText("Opened Nursing care");
    await click("Close");

    await click("Notes");
    await waitText("Add clinical note");
    await fillLabel("Notes", "Synthetic browser note");
    await click("Save note");
    await confirm();
    await waitText("Synthetic browser note");
    await click("Vitals");
    await waitText("SpO2");
    await fillLabel("SpO2 (%)", "1,000");
    await click("Save vitals");
    await click("Confirm IPD action");
    await waitText("Enter valid numbers");
    await click("Close");
    assert.equal(await evaluate("window.__auditWrites.length"), 1);
    await fillLabel("SpO2 (%)", "98");
    await click("Save vitals");
    await confirm();
    await waitText("Vital history");
    assert.equal(
      await evaluate("window.__auditWrites.at(-1).body[0].vitalMasterId"),
      13,
    );
    assert.equal(
      await evaluate(
        'Array.from(document.querySelectorAll("[aria-label]")).filter(el=>el.getAttribute("aria-label")==="Speak Temperature").length',
      ),
      0,
    );
    await assistantCommand(
      {
        partial: "temperature ninety",
        final:
          "temperature ninety eight point six BP one twenty over eighty pulse seventy two respiratory rate eighteen sugar one hundred ten oxygen ninety eight percent",
        delay: 700,
      },
      true,
    );
    await pause(150);
    assert.equal(await fieldValue("Temperature (F)"), "");
    await waitText("Systolic BP (mmHg): 120");
    assert.equal(await fieldValue("Temperature (F)"), "");
    await snapshot("vitals-voice-review-preview.png");
    await click("Apply assistant values");
    assert.equal(await fieldValue("Temperature (F)"), "98.6");
    assert.equal(await fieldValue("Systolic BP (mmHg)"), "120");
    await assistantCommand(
      "collection date 22 october 2026 collection time nine oh five am",
    );
    await waitText("Collection time: 09:05");
    await click("Apply assistant values");
    await fillLabel("History from date", "2026-10-22");
    await fillLabel("History to date", "2026-10-22");
    await click("Apply history dates");
    await click("Save vitals");
    await confirm();
    await waitText("2026-10-22 09:05");
    const vitalBatch = await evaluate("window.__auditWrites.at(-1).body");
    assert.equal(vitalBatch.length, 7);
    assert.equal(vitalBatch[0].addmissionId, "101");
    await snapshot("vitals-entry-preview.png");
    await assistantCommand(
      "open intake fluid five hundred ml tpn fifty ml blood one hundred ml feed one fifty ml medication thirty ml urine three hundred ml",
      true,
    );
    await waitText("Urine (ml): 300");
    await click("Apply assistant values");
    await waitText("Record intake / output");
    assert.equal(await fieldValue("Fluid (ml)"), "500");
    await snapshot("intake-entry-preview.png");
    await click("Save intake / output");
    await confirm();
    const intakeBatch = await evaluate("window.__auditWrites.at(-1).body");
    assert.deepEqual(
      intakeBatch.map((r) => r.vitalMasterId),
      [501, 502, 503, 504, 505, 506],
    );
    await assistantCommand("urine zero");
    await waitText("Urine (ml): 0");
    await click("Apply assistant values");
    await assistantCommand("save kar do");
    await waitText("Confirm form save");
    await click("Confirm form save");
    await waitText("Server confirmed the update.");
    assert.equal(
      await evaluate("window.__auditWrites.at(-1).body[0].finding"),
      "0",
    );
    await assistantCommand({ error: "not-allowed" }, true);
    await waitText("Speech permission denied");
    await click("Close");
    await assistantCommand("fluid 250 ml bhar do");
    await waitText("Fluid (ml): 250");
    await click("Apply assistant values");
    await fillLabel("Fluid (ml)", "250");
    assert.equal(await fieldValue("Fluid (ml)"), "250");
    const historyCount = await evaluate(
      "window.__clinicalHistoryRequests.length",
    );
    await fillLabel("History from date", "2026-02-30");
    await click("Apply history dates");
    await waitText("Choose a valid calendar date.");
    assert.equal(
      await evaluate("window.__clinicalHistoryRequests.length"),
      historyCount,
    );
    await fillLabel("History from date", await fieldValue("History to date"));
    await evaluate("window.__historyWrongPatient=true");
    await click("Apply history dates");
    await waitText("different patient or admission");
    await evaluate("window.__historyWrongPatient=false");
    await click("Apply history dates");

    await assistantCommand(
      { final: "Open notes notes delayed result", delay: 900 },
      true,
    );
    await pause(100);
    await click("Close");
    await click("Vitals");
    await waitText("Record vitals");
    await pause(1000);
    assert.equal(
      await evaluate('document.body.innerText.includes("Add clinical note")'),
      false,
    );
    await click("Open IPD assistant");
    await waitText("Your command");
    assert.equal(
      await evaluate(
        'document.body.innerText.includes("Review proposed values")',
      ),
      false,
    );
    await click("Close");
    await click("Nursing care");

    await waitText("Request nursing care");
    await choose("Care category", "Choose care category", "Observation");
    await choose("Care task", "Choose care task", "Reposition");
    await choose("Frequency", "Choose frequency", "1-1-1");
    await fillLabel("Duration days", "2");
    await fillLabel("Nursing notes", "Synthetic nursing note");
    await click("Review nursing request");
    await confirm();
    assert.equal(await evaluate("window.__ipdWrites.at(-1).body.ipdid"), 101);

    await click("Use nursing templates");
    await choose(
      "Diagnosis template",
      "Choose diagnosis template",
      "Fall risk",
    );
    await choose(
      "Planning template",
      "Choose planning template",
      "Prevent falls",
    );
    await choose(
      "Intervention template",
      "Choose intervention template",
      "Supervised mobilization",
    );
    await click("Apply nursing template");
    assert.equal(await fieldValue("Nursing diagnosis"), "Fall risk");
    await assistantCommand("Nursing diagnosis Observation");

    await waitText("Nursing diagnosis: Observation");
    await click("Apply assistant values");
    await fillLabel("Nursing diagnosis", "Observation");
    await fillLabel("Planning", "Comfort");
    await fillLabel("Intervention", "Reposition");
    await click("Review care plan");
    await confirm();
    await click("Visiting consultants");
    await waitText("Request visiting consultant");
    await choose(
      "Visiting consultant",
      "Choose visiting consultant",
      "Dr Visitor",
    );
    await click("Review consultant request");
    await confirm();
    assert.equal(await evaluate("window.__ipdWrites.at(-1).body.fees"), 450);
    await click("Allergies");
    await waitText("Record allergy");
    await fillLabel("Allergy name", "Synthetic allergy");
    await fillLabel("Reaction", "Synthetic reaction");
    await click("Review allergy");
    await confirm();
    await click("Prescriptions");
    await waitText("Prescribe medicines");
    await choose("Medicine", "Choose medicine", "TAB Synthetic medicine");
    await fillLabel("Dosage pattern", "1-0-1");
    await fillLabel("Frequency", "Twice daily");
    await fillLabel("Duration days", "3");
    await fillLabel("Quantity", "6");
    await click("Add medicine to prescription");
    await choose(
      "Pharmacy location",
      "Choose pharmacy location",
      "Main pharmacy",
    );
    await click("Review prescription");
    await confirm();
    assert.equal(
      await evaluate(
        "window.__ipdWrites.at(-1).body.priscriptionmedicinelist[0].medicine_id",
      ),
      77,
    );
    await click("Investigations");
    await waitText("Request investigations");
    await choose("Investigation test", "Choose investigation test", "CBC");
    await waitText("Configured charge: 300");
    await click("Select all test parameters");
    await click("Add test to request");
    await click("Review investigation request");
    await confirm();
    assert.equal(
      await evaluate(
        "window.__ipdWrites.at(-1).body.testList[0].patient_ipd_admissionid",
      ),
      101,
    );
    await click("Bed transfer");
    await waitText("Transfer bed / ward");
    await choose("Ward", "Choose ward", "New ward");
    await choose("Available bed", "Choose available bed", "B-14");
    await fillLabel("Transfer time", "09:05");
    await click("Review bed transfer");
    await confirm();
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.shiftingTime"),
      "09:05:00",
    );

    await waitText("Current: New ward / B-14");
    await click("Assessment log");
    await waitText("Arrival and assessment log");
    for (const [label, value] of Object.entries({
      "Arrival date": "2026-10-22",
      "Arrival time": "09:00",
      "Assessment start date": "2026-10-22",
      "Assessment start time": "09:05",
      "Assessment end date": "2026-10-22",
      "Assessment end time": "09:10",
    }))
      await fillLabel(label, value);
    await click("Review assessment log");
    await confirm();
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.assesmentEndTime"),
      "2026-10-22 09:10:00",
    );
    await click("Admission details");
    await waitText("Admission clinical details");
    await fillLabel("Chief complaints", "Synthetic observation");
    await click("Review admission details");
    await confirm();
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.past_history_dm_check"),
      true,
    );
    await click("OT / Panchakarma");
    await waitText("OT / Panchakarma booking");
    await choose("OT department", "Choose ot department", "Surgical");
    await choose("Procedure", "Choose procedure", "Synthetic procedure");
    await choose("OT room", "Choose ot room", "Theatre 1");
    await choose("OT start time", "Choose ot start time", "10:30");
    await choose("Surgeon", "Choose surgeon", "Dr Surgeon");
    await click("Review OT booking");
    await confirm();
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.departmentId"),
      4,
    );
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.bookedByUserid"),
      71,
    );

    await click("Documents");
    await waitText("Patient documents");
    await click("Choose document");
    for (let i = 0; i < 100; i++) {
      if (await evaluate('!!document.querySelector("input[type=file]")')) break;
      await pause(100);
    }
    await evaluate(
      '(()=>{const input=document.querySelector("input[type=file]");const data=new DataTransfer();const bytes=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII="),c=>c.charCodeAt(0));data.items.add(new File([bytes],"synthetic-ipd.png",{type:"image/png"}));input.files=data.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()',
    );
    await waitText("synthetic-ipd.png");
    await fillLabel("Document description", "Synthetic document");
    await click("Review document upload");
    await confirm();
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body[0].ipdOrOpd"),
      "101",
    );
    assert.match(
      await evaluate("window.__ipdWrites.at(-1).body[0].fileDataUrl"),
      /^data:image\/png;base64,/,
    );
    await click("MRD");

    await waitText("Medical record department");
    await fillLabel("Shelf number", "S1");
    await fillLabel("MRD place", "Archive");
    await click("Review MRD record");
    await confirm();
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.shelfNo"),
      "S1",
    );
    await click("Medicine return");
    await waitText("Return IPD medicines");
    await choose(
      "Returnable medicine",
      "Choose returnable medicine",
      "Synthetic medicine / Bill Synthetic / Available 2",
    );
    await fillLabel("Return quantity", "1");
    await fillLabel("Return remark", "Synthetic");
    await click("Review medicine return");
    await confirm();
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.medicineList[0].quantity"),
      1,
    );

    for (const label of [
      "Discharge",
      "Charges",
      "Packages",
      "View account",
      "Advance / refund",
    ])
      assert.equal(
        await evaluate(
          'Array.from(document.querySelectorAll("[role=button]")).some(el=>el.innerText.trim()===' +
            JSON.stringify(label) +
            ")",
        ),
        false,
        "Excluded IPD button " + label,
      );
    await assistantCommand("open discharge");
    await waitText("Billing and discharge are not available in this app.");
    await click("Close");
    await click("Auto Care");
    await waitText("Auto Care diagnosis");
    await choose(
      "Auto Care diagnosis",
      "Choose auto care diagnosis",
      "Synthetic diagnosis",
    );
    await click("Select: Synthetic problem");
    await waitText("Synthetic intervention");
    await snapshot("ipd-autocare-preview.png");
    await click("Review Auto Care insertion");
    await confirm();
    assert.equal(await evaluate("window.__ipdWrites.at(-1).kind"), "auto-care");
    assert.deepEqual(await evaluate("window.__ipdWrites.at(-1).body"), {
      ipdid: "101",
      patientid: "100",
      diagnosisid: 6,
      problemids: "88",
    });
    await evaluate("history.back()");
    await waitText("IPD workspace");
    assert.equal(
      await evaluate('document.body.innerText.includes("Discharged patients")'),
      false,
    );

    await click("New IPD admission");
    await waitText("Select registered patient");
    assert.equal(
      await evaluate(
        'document.body.innerText.includes("Registered Patient / REG-200")',
      ),
      false,
    );
    assert.equal(
      await evaluate(
        "window.__patientSearchRequests.filter(r=>r.kind==='registered').length",
      ),
      0,
      "Blank registration search must not fetch patients",
    );
    await fillLabel("Patient search", "Registered");
    await waitText("Registered Patient / REG-200");
    await click("Registered Patient / REG-200");
    await choose("Admission ward", "Choose admission ward", "General ward");
    await choose("Admission bed", "Choose admission bed", "C-15");
    await choose(
      "Primary consultant",
      "Choose primary consultant",
      "Primary Doctor",
    );
    await click("Review new admission");
    await click("Confirm IPD action");
    await waitText("IPD workspace");
    assert.equal(await evaluate("window.__ipdWrites.at(-1).kind"), "admission");
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.rateCategory"),
      2,
    );
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.patientid"),
      "200",
    );

    await click("New IPD admission");
    await waitText("Select registered patient");
    await click("Add new patient");
    await waitText("First name");
    assert.equal(
      await evaluate(
        'Array.from(document.querySelectorAll("input")).some(input=>input.getAttribute("aria-label")==="First name")',
      ),
      true,
      "Patient name uses a compact single-line input",
    );
    await fillLabel("First name", "New");
    await fillLabel("Last name", "Patient");
    await fillLabel("Date of birth", "1991-06-12");
    await choose("Gender", "Choose gender", "Female");
    await fillLabel("Mobile number", "9000000001");
    await fillLabel("Address", "Synthetic new address");
    await choose("State", "Choose state", "Maharashtra");
    await choose("City", "Choose city", "Pune");
    for (const width of [360, 430, 1280]) {
      await call("Emulation.setDeviceMetricsOverride", {
        width,
        height: 932,
        deviceScaleFactor: 1,
        mobile: width < 600,
      });
      const size = await evaluate(
        "({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})",
      );
      assert.ok(
        size.scrollWidth <= size.width,
        "Registration form fits " + width,
      );
    }
    await call("Emulation.setDeviceMetricsOverride", {
      width: 430,
      height: 932,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await snapshot("new-patient-registration-preview.png");
    await click("Review patient registration");
    await click("Confirm IPD action");
    await waitText("Synthetic registration rejection");
    assert.equal(await fieldValue("First name"), "New");
    await click("Close");
    await click("Review patient registration");
    await click("Confirm IPD action");
    await waitText("New IPD admission");
    await waitText("NEW PATIENT");
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).kind"),
      "registration",
    );
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.mobile_number"),
      "9000000001",
    );
    await choose("Admission ward", "Choose admission ward", "General ward");
    await choose("Admission bed", "Choose admission bed", "D-16");
    await choose(
      "Primary consultant",
      "Choose primary consultant",
      "Primary Doctor",
    );
    await click("Review new admission");
    await click("Confirm IPD action");
    await waitText("IPD workspace");
    assert.equal(
      await evaluate("window.__ipdWrites.at(-1).body.patientid"),
      "302",
    );

    for (const width of [360, 430, 1280]) {
      await call("Emulation.setDeviceMetricsOverride", {
        width,
        height: 932,
        deviceScaleFactor: 1,
        mobile: width < 600,
      });
      const m = await evaluate(
        "({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})",
      );
      assert.ok(m.scrollWidth <= m.width, "IPD form fits " + width);
    }
    await call("Emulation.setDeviceMetricsOverride", {
      width: 430,
      height: 932,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await evaluate(
      'Array.from(document.querySelectorAll("[role=tab]")).find(el=>el.innerText.includes("Home")).click()',
    );
    await waitText("Your workspace");
    await click("My HR");
    await waitText("Your people workspace");
    await snapshot("hr-preview.png");
    await click("Employee profile");
    await waitText("Test employee");
    await evaluate("history.back()");
    await waitText("Your people workspace");
    await click("Leave requests");
    await waitText("Synthetic leave");
    await waitText("Page 1");
    await fill(0, "bad-date");
    await click("Apply filters");
    await waitText("Enter dates as YYYY-MM-DD.");
    await fill(0, "2026-10-01");
    await fill(1, "2026-10-31");
    await click("Apply filters");
    await waitText("Synthetic leave");
    await evaluate("history.back()");
    await waitText("Your people workspace");
    await evaluate("history.back()");
    await waitText("Your workspace");
    await click("My tasks");
    await waitText("Make today count");
    await waitText("Review shift handover");
    await snapshot("tasks-preview.png");
    await click("Star Review shift handover");
    await click("Starred");
    await waitText("Review shift handover");
    await click("Assigned to me");
    await waitText("Upcoming stock review");
    await click("Upcoming");
    await waitText("Upcoming stock review");
    await click("Done");
    await waitText("Completed checklist");
    await click("Today");
    await fillLabel("Search tasks", "no-such-task");
    await waitText("No tasks in this view");
    await fillLabel("Search tasks", "");
    await click("Filters");
    await waitText("Task filters");
    await click("All categories");
    await click("Filter category: Clinical");
    await click("All subcategories");
    await click("Filter subcategory: Ward");
    await click("Close");
    await waitText("Review shift handover");
    await click("Filters (active)");
    await click("Clear task filters");
    await click("Close");
    await click("New task");
    await waitText("Create a task");
    await click("Create task");
    await waitText("Enter a task title.");
    assert.equal(await evaluate("window.__taskWrites.length"), 0);
    await fillLabel("Task title", "Browser task lifecycle");
    await fillLabel("Task description", "Synthetic task description");
    await click("Dictate description");
    for (let i = 0; i < 50; i++) {
      if (
        await evaluate(
          'Array.from(document.querySelectorAll("textarea")).some(input=>input.value==="Synthetic dictated task text")',
        )
      )
        break;
      await pause(100);
    }
    assert.equal(
      await evaluate(
        'Array.from(document.querySelectorAll("textarea")).find(input=>input.getAttribute("aria-label")==="Task description"&&input.getClientRects().length).value',
      ),
      "Synthetic dictated task text",
    );
    await click("Choose task category");
    await click("Task category: Clinical");
    await click("No subcategory");
    await click("Task subcategory: Ward");
    await click("Medium");
    await click("Priority: High");
    await click("Never");
    await click("Repeat: Custom");
    await fillLabel("Repeat every (days)", "2");
    await click("Unassigned");
    await click("Assign to: Nurse Mira");
    await snapshot("task-create-preview.png");
    await click("Create task");
    await waitText("Synthetic task save rejection");
    assert.equal(
      await evaluate(
        'Array.from(document.querySelectorAll("input")).find(input=>input.getAttribute("aria-label")==="Task title"&&input.getClientRects().length).value',
      ),
      "Browser task lifecycle",
    );
    await click("Create task");
    await waitText("Make today count");
    await waitText("Browser task lifecycle");
    await click("View task Browser task lifecycle");
    await waitText("TASK DETAILS");
    await waitText("Nurse Mira");
    await click("Post comment");
    await waitText("Enter a comment.");
    await fillLabel("Task comment", "Synthetic task comment");
    await call("Browser.grantPermissions", {
      origin: new URL(baseUrl).origin,
      permissions: ["geolocation"],
    });
    await call("Emulation.setGeolocationOverride", {
      latitude: 19.07,
      longitude: 72.87,
      accuracy: 10,
    });
    await click("Use current location");
    for (let i = 0; i < 100; i++) {
      if (
        await evaluate(
          'Array.from(document.querySelectorAll("input")).some(input=>input.getAttribute("aria-label")==="Comment location (optional)"&&input.value.includes("19.07000"))',
        )
      )
        break;
      await pause(100);
    }
    assert.equal(
      await evaluate(
        'Array.from(document.querySelectorAll("input")).find(input=>input.getAttribute("aria-label")==="Comment location (optional)"&&input.getClientRects().length).value',
      ),
      "19.07000, 72.87000",
    );
    await click("Post comment");
    await waitText("Comment saved.");
    await waitText("Synthetic task comment");
    await snapshot("task-detail-preview.png");
    await click("Edit task");
    await waitText("Save task changes");
    await fillLabel("Task title", "Browser task edited");
    await click("Save task changes");
    await waitText("TASK DETAILS");
    await waitText("Browser task edited");
    await click("Mark completed");
    await waitText("Task completed.");
    await waitText("Reopen task");
    await click("Reopen task");
    await waitText("Task reopened.");
    await fillLabel("History date", "2026-02-30");
    await click("Load task history");
    await waitText("Choose a valid history date.");
    const todayForHistory = await evaluate(
      'new Date().getFullYear()+"-"+String(new Date().getMonth()+1).padStart(2,"0")+"-"+String(new Date().getDate()).padStart(2,"0")',
    );
    await fillLabel("History date", todayForHistory);
    await click("Load task history");
    await waitText("Recorded synthetic history");
    const taskWrites = await evaluate("window.__taskWrites");
    assert.equal(taskWrites.length, 6);
    assert.equal(taskWrites[1].body.taskCategoryId, 8);
    assert.equal(taskWrites[1].body.taskSubCategoryId, 9);
    assert.equal(
      taskWrites[1].body.discription,
      "Synthetic dictated task text",
    );
    assert.equal(taskWrites[1].body.assignedTo, "Nurse Mira");
    assert.equal(taskWrites[1].body.repeatType, "CUSTOM");
    assert.equal(taskWrites[1].body.repeatInterval, 2);
    assert.equal(taskWrites[2].body.comment, "Synthetic task comment");
    assert.equal(taskWrites[2].body.latitude, 19.07);
    assert.equal(taskWrites[3].body.id, 4);
    assert.equal(taskWrites[3].body.taskName, "Browser task edited");
    assert.equal(taskWrites[4].body.status, "COMPLETED");
    assert.equal(taskWrites[5].body.status, "TODAY");
    await evaluate("history.back()");
    await waitText("Make today count");
    await click("Calendar");
    await click("Load calendar history");
    await waitText("Completed checklist");
    await snapshot("task-calendar-preview.png");
    for (const width of [360, 430, 1280]) {
      await call("Emulation.setDeviceMetricsOverride", {
        width,
        height: 932,
        deviceScaleFactor: 1,
        mobile: width < 600,
      });
      const metric = await evaluate(
        "({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})",
      );
      assert.ok(
        metric.scrollWidth <= metric.width,
        "Task calendar fits width " + width,
      );
    }
    await call("Emulation.setDeviceMetricsOverride", {
      width: 430,
      height: 932,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await click("New task");
    await waitText("Create a task");
    await click("Manage categories");
    await waitText("Task categories");
    await fillLabel("Category name", "Browser category");
    await click("Save category");
    await waitText("Category saved.");
    await waitText("Browser category");
    await click("Category");
    await click("Create: Subcategory");
    await click("Choose parent category");
    await click("Parent category: Browser category");
    await fillLabel("Subcategory name", "Browser subcategory");
    await click("Save subcategory");
    await waitText("Subcategory saved.");
    await waitText("Browser subcategory");
    await click("Close");
    await click("Cancel task changes");
    await waitText("Make today count");
    const categoryWrites = await evaluate("window.__taskWrites.slice(-2)");
    assert.equal(categoryWrites[0].body.code, "BROWSER_CATEGORY");
    assert.equal(categoryWrites[1].body.categoryId, 10);
    assert.equal(categoryWrites[1].body.category_id, 10);
    await evaluate("history.back()");
    await waitText("Your workspace");
    await evaluate(
      'Array.from(document.querySelectorAll("[role=button]")).find(button => button.getAttribute("aria-label") === "Settings").click()',
    );
    await waitText("Account settings");
    await click("Sign out");
    await waitText("Login to SmartBuddy");
    // Also complete a fresh email-selected login successfully.
    await fill(0, "smoke-test");
    await fill(1, "test-password");
    await click("Login");
    await waitText("Choose your verification method");
    await pause(350);
    await fill(0, "audit@example.invalid");
    await click("Send email OTP");
    await waitText("We sent a code to audit@example.invalid.");
    await fill(0, "123456");
    await waitText("Your workspace");
    const emailSuccess = (await evaluate("window.__otpRequests")).at(-1);
    assert.ok(
      emailSuccess.url.endsWith("/master/ipd/notes/sendEmailOTP/verifyOTP"),
    );
    assert.equal(emailSuccess.body.userOtp, "123456");
    await click("Settings");
    await waitText("Account settings");
    await click("Sign out");
    await waitText("Login to SmartBuddy");
    await navigate("/forgot-password", "Reset your password");
    await fill(0, "smoke-test");
    await fill(1, "audit@example.invalid");
    await click("Send email OTP");
    await waitText("Check your email");
    await fill(2, "123456");
    await click("Verify OTP");
    await waitText("Choose your new password");
    await fill(2, "synthetic-password");
    await fill(3, "synthetic-password");
    await click("Update password");
    await waitText("Password updated");
    await call("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await navigate("/login", "Login to SmartBuddy");
    await pause(100);
    assert.equal(
      await evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'),
      true,
    );
    assert.equal(
      await evaluate(
        '(() => { let node = document.querySelector("[role=heading]"); if (!node) return false; while (node) { if (Number(getComputedStyle(node).opacity) < 0.99) return false; node = node.parentElement; } return true; })()',
      ),
      true,
      "Reduced-motion login stays visible without waiting for an entrance animation",
    );
    console.log(
      "Browser smoke passed: mobile layout, login validation, password reset, protected routes, mocked encrypted login/OTP/logout, mocked task lifecycle/category/calendar/dictation/location, and IPD care/registration/Auto Care checks with billing and discharge excluded.",
    );
    fs.writeFileSync(
      "docs/browser-smoke.json",
      JSON.stringify(
        {
          viewport: metrics,
          loginValidation: true,
          passwordResetPage: true,
          mockPasswordResetAllSteps: true,
          mockClinicalSaveAndReadback: true,
          clinicalInvalidCommaBlocked: true,
          unauthenticatedPatientRouteBlocked: true,
          mockLoginOtpAndLogout: true,
          selectedEmailAndMobileLogin: true,
          noAutomaticBothChannelSend: true,
          otpInvalidInputAndWrongCodeBlocked: true,
          otpResendAndChannelReset: true,
          otpResendCooldownSeconds: 300,
          responsiveLoginWidths: [360, 430, 1280],
          reducedMotion: true,
          hrProfileAndDateFilterValidation: true,
          exportedDirectory: "dist/verified",
          namedClinicalVoiceReviewAndApply: true,
          clinicalSpokenDateTime: true,
          clinicalWrongFieldAndPermissionFallback: true,
          clinicalVoiceTabSwitchCancellation: true,
          intakeRealMasterPayloadAndHistory: true,
          commonIpdAssistantAndZeroReading: true,
          conversationalHinglishAutomaticTargeting: true,
          mixedSectionsAskForClarification: true,
          nursingPlanAutomaticFormTarget: true,
          assistantApplyReturnsToForm: true,
          assistantTypedRecoveryAfterSpeechDenial: true,
          assistantSaveHasOneExplicitConfirmation: true,
          assistantHasNoMandatoryTargetDropdowns: true,
          bedAssessmentAdmissionDetailsOtMrdMedicineReturn: true,
          syntheticDocumentPickerAndUpload: true,
          registeredPatientAdmissionWithWardDefault: true,
          billingAndDischargeExcluded: true,
          excludedCommandsHandledWithoutSaving: true,
          sourceNursingTemplatesAndAutoCare: true,
          searchOnlyIpdAndRegistrationLists: true,
          newPatientRegistrationFailureRecoveryAndAdmission: true,
          noInitialPatientFetchOnSearchScreens: true,
          responsiveRegistrationWidths: [360, 430, 1280],
          noPerFieldClinicalMicrophones: true,
          clinicalPatientScopeAndDateValidation: true,
          responsiveClinicalWidths: [360, 430, 1280],
          taskCreateEditCommentCompleteReopen: true,
          taskCategoryAndSubcategoryCreation: true,
          taskAssignedStarredSearchAndCalendar: true,
          taskFailedSavePreservesDraft: true,
          taskMockDictationAndLocation: true,
          responsiveTaskWidths: [360, 430, 1280],
          redesignedWorkspaceRoutes: ["home", "patients", "hr", "tasks"],
        },
        null,
        2,
      ),
    );
    await call("Browser.close").catch(() => {});
  } finally {
    if (socket?.readyState === WebSocket.OPEN) socket.close();
    chrome.kill();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
