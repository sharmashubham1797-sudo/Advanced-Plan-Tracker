
"use strict";

/* ==========================================
   PLAN TRACKER - MAIN APPLICATION
   Storage: Browser LocalStorage
========================================== */

let plans = [];
let selectedPlanId = null;
let editingPlanId = null;

const $ = id => document.getElementById(id);


/* ==========================================
   COMMON HELPERS
========================================== */

function generateId() {
    return crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]);
}

function todayDate() {
    const d = new Date();

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
        return false;
    }

    const d = new Date(value + "T12:00:00");

    return !isNaN(d.getTime()) &&
        d.getFullYear() === +value.slice(0, 4) &&
        d.getMonth() + 1 === +value.slice(5, 7) &&
        d.getDate() === +value.slice(8, 10);
}

function formatDisplay(value) {
    return new Date(value + "T12:00:00").toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function showToast(message) {
    const toast = $("toast");

    if (!toast) {
        alert(message);
        return;
    }

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(window.toastTimer);

    window.toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2500);
}


/* ==========================================
   LOAD AND SAVE - LOCAL STORAGE
========================================== */

async function loadPlans() {

    const result = PlanStorage.load();

    if (!result.success) {
        showToast(result.message || "Unable to load saved plans.");
        plans = [];
        return false;
    }

    plans = result.plans;

    if (result.recovered) {
        showToast("Saved data recovered from automatic backup!");
    }

    console.log("Plans loaded from LocalStorage:", plans);

    return true;
}


async function savePlans() {

    const saved = PlanStorage.save(plans);

    if (!saved) {
        showToast("Data could not be saved. Browser storage may be full.");
        return false;
    }

    console.log("Plans successfully saved in LocalStorage.");

    return true;
}


/* ==========================================
   DATE AND PROGRESS
========================================== */

function getPlanDates(plan) {

    const dates = [];

    const start = new Date(plan.start + "T12:00:00");
    const end = new Date(plan.end + "T12:00:00");

    while (start <= end) {

        const y = start.getFullYear();
        const m = String(start.getMonth() + 1).padStart(2, "0");
        const d = String(start.getDate()).padStart(2, "0");

        dates.push(`${y}-${m}-${d}`);

        start.setDate(start.getDate() + 1);
    }

    return dates;
}


function getCompletedDays(plan) {
    return getPlanDates(plan).filter(d => plan.done.includes(d)).length;
}


function getRemainingDays(plan) {
    return getPlanDates(plan).length - getCompletedDays(plan);
}


function getPercentage(plan) {

    const total = getPlanDates(plan).length;

    return total
        ? Math.round(getCompletedDays(plan) / total * 100)
        : 0;
}


function getPlanStatus(plan) {

    if (getPercentage(plan) === 100) {
        return "Completed";
    }

    if (plan.end < todayDate()) {
        return "Overdue";
    }

    if (plan.start > todayDate()) {
        return "Upcoming";
    }

    return "Active";
}


/* ==========================================
   NAVIGATION
========================================== */

function showPage(pageId) {

    document.querySelectorAll(".page").forEach(page => {
        page.classList.remove("active");
    });

    const page = $(pageId);

    if (page) {
        page.classList.add("active");
    }

    document.querySelectorAll(".nav-btn").forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.page === pageId
        );

    });

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


/* ==========================================
   CREATE NEW PLAN
========================================== */

function openCreatePage() {

    editingPlanId = null;

    $("planForm").reset();

    $("formHeading").textContent = "Create New Plan";
    $("saveBtn").textContent = "Save Plan";
    $("cancelEdit").hidden = true;

    $("startDate").value = todayDate();
    $("endDate").value = todayDate();

    showPage("create");
}


/* ==========================================
   SAVE AND UPDATE PLAN
========================================== */

$("planForm").addEventListener("submit", async function(event) {

    event.preventDefault();

    const name = $("planName").value.trim();
    const start = $("startDate").value;
    const end = $("endDate").value;

    if (!name || !validDate(start) || !validDate(end)) {

        showToast("Please enter valid details.");

        return;
    }

    if (end < start) {

        showToast("End date cannot be before start date.");

        return;
    }

    const duration = (
        new Date(end + "T12:00:00") -
        new Date(start + "T12:00:00")
    ) / 86400000 + 1;

    if (duration > 1000) {

        showToast("Maximum plan duration is 1000 days.");

        return;
    }


    /* UPDATE EXISTING PLAN */

    if (editingPlanId) {

        const plan = plans.find(p => p.id === editingPlanId);

        if (!plan) return;

        const oldPlan = {
            ...plan,
            done: [...plan.done]
        };

        plan.name = name;
        plan.start = start;
        plan.end = end;

        plan.done = plan.done.filter(d =>
            d >= start && d <= end
        );

        if (!(await savePlans())) {

            Object.assign(plan, oldPlan);

            return;
        }

        editingPlanId = null;

        refreshApplication();

        openPlanDetails(plan.id);

        showToast("Plan updated successfully!");

        return;
    }


    /* CREATE NEW PLAN */

    const newPlan = {
        id: generateId(),
        name,
        start,
        end,
        done: []
    };

    plans.unshift(newPlan);

    if (!(await savePlans())) {

        plans.shift();

        return;
    }

    refreshApplication();

    openPlanDetails(newPlan.id);

    showToast("New plan created successfully!");

});


/* ==========================================
   DASHBOARD
========================================== */

function renderDashboard() {

    const totalDays = plans.reduce(
        (sum, plan) => sum + getPlanDates(plan).length,
        0
    );

    const completedDays = plans.reduce(
        (sum, plan) => sum + getCompletedDays(plan),
        0
    );

    const percentage = totalDays
        ? Math.round(completedDays / totalDays * 100)
        : 0;

    const completedPlans = plans.filter(
        p => getPlanStatus(p) === "Completed"
    ).length;


    $("overallPercent").textContent = percentage + "%";

    $("ringPercent").textContent = percentage + "%";

    $("overallRing").style.setProperty(
        "--progress",
        percentage + "%"
    );

    $("overallText").textContent = totalDays
        ? `${completedDays} of ${totalDays} days completed`
        : "Start your first plan";

    $("totalPlans").textContent = plans.length;

    $("completedPlans").textContent = completedPlans;

    $("activePlans").textContent =
        plans.length - completedPlans;


    $("dashboardPlans").innerHTML = plans.length
        ? plans.map(createPlanCard).join("")
        : `
            <div class="empty-state">
                <div style="font-size:40px">🚀</div>
                <h3>No Plans Created Yet</h3>
                <p>Create your first plan to get started.</p>

                <button
                    class="primary-btn full-btn"
                    onclick="openCreatePage()">
                    Create First Plan
                </button>
            </div>
        `;

    renderAchievements();
}


/* ==========================================
   ACHIEVEMENTS
========================================== */

function renderAchievements() {

    const completed = plans.filter(
        p => getPlanStatus(p) === "Completed"
    );

    $("achievements").innerHTML = completed.length
        ? `<h3>🏆 ${completed.length} Plans Completed!</h3>` +
          completed.map(p =>
              `<p>✓ ${escapeHTML(p.name)}</p>`
          ).join("")
        : "Complete your first plan to earn an achievement.";
}


/* ==========================================
   PLAN CARDS
========================================== */

function createPlanCard(plan) {

    const percentage = getPercentage(plan);
    const completed = getCompletedDays(plan);
    const total = getPlanDates(plan).length;
    const status = getPlanStatus(plan);

    return `
        <div class="plan-card"
             role="button"
             tabindex="0"
             onclick="openPlanDetails('${escapeHTML(plan.id)}')"
             onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openPlanDetails('${escapeHTML(plan.id)}')}">

            <div class="plan-top">

                <h3>${escapeHTML(plan.name)}</h3>

                <span class="status-badge ${status.toLowerCase()}">
                    ${status}
                </span>

            </div>

            <div class="plan-dates">
                ${formatDisplay(plan.start)} - ${formatDisplay(plan.end)}
            </div>

            <div class="progress-bar">
                <div style="width:${percentage}%"></div>
            </div>

            <div class="plan-bottom">

                <span>${completed}/${total} days completed</span>

                <strong>${percentage}% →</strong>

            </div>

        </div>
    `;
}


/* ==========================================
   MY PLANS
========================================== */

function renderAllPlans() {

    $("planCount").textContent = plans.length + " Plans";

    $("allPlans").innerHTML = plans.length
        ? plans.map(createPlanCard).join("")
        : `
            <div class="empty-state">
                <div style="font-size:40px">📋</div>
                <h3>No Plans Available</h3>
                <p>Your created plans will appear here.</p>
            </div>
        `;
}


/* ==========================================
   PLAN DETAILS
========================================== */

function openPlanDetails(id) {

    const plan = plans.find(p => p.id === id);

    if (!plan) return;

    selectedPlanId = id;

    const percentage = getPercentage(plan);

    $("detailName").textContent = plan.name;

    $("detailDates").textContent =
        formatDisplay(plan.start) + " - " + formatDisplay(plan.end);

    $("detailPercent").textContent = percentage + "%";

    $("detailRingText").textContent = percentage + "%";

    $("detailRing").style.setProperty(
        "--progress",
        percentage + "%"
    );

    $("detailBar").style.width = percentage + "%";

    $("doneDays").textContent = getCompletedDays(plan);

    $("remainingDays").textContent = getRemainingDays(plan);

    $("detailStatus").textContent =
        "Status: " + getPlanStatus(plan);

    renderCalendar(plan);

    showPage("details");
}


/* ==========================================
   DAILY COMPLETION CALENDAR
========================================== */

function renderCalendar(plan) {

    const grid = $("calendarGrid");

    const dates = getPlanDates(plan);

    const firstDay = new Date(
        plan.start + "T12:00:00"
    ).getDay();

    let html = "";

    for (let i = 0; i < firstDay; i++) {
        html += "<div></div>";
    }

    dates.forEach(date => {

        const day = new Date(
            date + "T12:00:00"
        ).getDate();

        const completed = plan.done.includes(date);

        const isToday = date === todayDate();

        html += `
            <button type="button"
                class="day-btn ${completed ? "done" : ""} ${isToday ? "today" : ""}"
                data-date="${date}"
                aria-pressed="${completed}">

                <span>${day}</span>

                <small>${completed ? "✓ Done" : "Tap"}</small>

            </button>
        `;

    });

    grid.innerHTML = html;
}


/* ==========================================
   MARK DAY COMPLETED / UNDO
========================================== */

$("calendarGrid").addEventListener("click", async function(event) {

    const button = event.target.closest("[data-date]");

    if (!button || !selectedPlanId) return;

    const plan = plans.find(p => p.id === selectedPlanId);

    if (!plan) return;

    const date = button.dataset.date;

    const oldDone = [...plan.done];

    if (plan.done.includes(date)) {

        plan.done = plan.done.filter(d => d !== date);

    } else {

        plan.done.push(date);

    }

    if (!(await savePlans())) {

        plan.done = oldDone;

        return;
    }

    refreshApplication();

    openPlanDetails(plan.id);

    showToast(
        plan.done.includes(date)
            ? "Day completed successfully! ✓"
            : "Completion undone"
    );

});


/* ==========================================
   EDIT PLAN
========================================== */

function editCurrentPlan() {

    const plan = plans.find(p => p.id === selectedPlanId);

    if (!plan) return;

    editingPlanId = plan.id;

    $("planName").value = plan.name;

    $("startDate").value = plan.start;

    $("endDate").value = plan.end;

    $("formHeading").textContent = "Update Plan";

    $("saveBtn").textContent = "Update Plan";

    $("cancelEdit").hidden = false;

    showPage("create");
}


/* ==========================================
   DELETE PLAN
========================================== */

async function deleteCurrentPlan() {

    const plan = plans.find(
        p => p.id === selectedPlanId
    );

    if (!plan) {

        showToast("Plan not found!");

        return;
    }

    const confirmDelete = confirm(
        `Are you sure you want to delete "${plan.name}"?`
    );

    if (!confirmDelete) return;

    const originalPlans = [...plans];

    plans = plans.filter(
        p => p.id !== selectedPlanId
    );

    try {

        const saved = await savePlans();

        if (!saved) {

            plans = originalPlans;

            refreshApplication();

            showToast("Delete failed! Data restored.");

            return;
        }

        selectedPlanId = null;

        refreshApplication();

        showPage("plans");

        showToast("Plan deleted successfully!");

    } catch (error) {

        console.error("DELETE ERROR:", error);

        plans = originalPlans;

        refreshApplication();

        showToast("Something went wrong while deleting!");

    }

}


/* ==========================================
   2D / 3D VIEW
========================================== */

const view3DToggle = $("view3DToggle");

if (view3DToggle) {

    view3DToggle.classList.remove("active");

    document.body.classList.remove("view-3d");

    view3DToggle.textContent = "✦ 3D VIEW";

    view3DToggle.addEventListener("click", function() {

        const enabled = document.body.classList.toggle("view-3d");

        this.classList.toggle("active", enabled);

        this.textContent = enabled
            ? "✧ 2D VIEW"
            : "✦ 3D VIEW";

        showToast(
            enabled
                ? "3D Experience Activated!"
                : "2D View Activated!"
        );

    });

}


/* ==========================================
   MANUAL BACKUP AND RESTORE
========================================== */

const backupButton = $("backupBtn");

const restoreButton = $("restoreBtn");

const restoreFileInput = $("restoreFile");


/* MANUAL BACKUP */

if (backupButton) {

    backupButton.addEventListener("click", function() {

        const result = PlanStorage.exportBackup();

        showToast(result.message);

    });

}


/* OPEN RESTORE FILE SELECTOR */

if (restoreButton && restoreFileInput) {

    restoreButton.addEventListener("click", function() {

        restoreFileInput.click();

    });


    /* RESTORE SELECTED JSON FILE */

    restoreFileInput.addEventListener("change", async function() {

        const file = this.files && this.files[0];

        if (!file) return;

        const confirmed = confirm(
            "Restore this backup? Your current plans will be replaced. " +
            "A copy of the current data will be kept as an automatic backup."
        );

        if (!confirmed) {

            this.value = "";

            return;
        }

        const result = await PlanStorage.importBackup(file);

        if (!result.success) {

            showToast(result.message);

            this.value = "";

            return;
        }

        plans = result.plans;

        selectedPlanId = null;

        editingPlanId = null;

        refreshApplication();

        showPage("dashboard");

        showToast(result.message);

        this.value = "";

    });

}


/* ==========================================
   NAVIGATION BUTTONS
========================================== */

document.querySelectorAll(".nav-btn").forEach(button => {

    button.addEventListener("click", function() {

        const page = this.dataset.page;

        if (page === "dashboard") {

            refreshApplication();

            showPage("dashboard");

        } else if (page === "plans") {

            renderAllPlans();

            showPage("plans");

        } else if (page === "create") {

            openCreatePage();

        }

    });

});


/* ==========================================
   REFRESH APPLICATION
========================================== */

function refreshApplication() {

    renderDashboard();

    renderAllPlans();

}


/* ==========================================
   INITIALIZE APPLICATION
========================================== */

async function initializeApp() {

    try {

        const loaded = await loadPlans();

        if (!loaded) {

            showToast("Saved data could not be loaded!");

            console.error("Application stopped: LocalStorage unavailable");

            return;
        }

        $("currentDate").textContent =
            new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });

        $("startDate").value = todayDate();

        $("endDate").value = todayDate();

        refreshApplication();

        showPage("dashboard");

        console.log(
            "Plan Tracker initialized from LocalStorage!",
            plans
        );

    } catch (error) {

        console.error("INITIALIZATION ERROR:", error);

        showToast("Application initialization failed!");

    }

}


/* =========================================
   PREMIUM CUSTOM 3D CALENDAR
========================================= */

(function setupPremiumCalendar() {

    const startInput = $("startDate");

    const endInput = $("endDate");

    if (!startInput || !endInput) return;

    let activeInput = null;

    let viewDate = new Date();

    let selectedDate = "";


    /* CREATE CALENDAR OVERLAY */

    const overlay = document.createElement("div");

    overlay.className = "date-picker-overlay";

    overlay.innerHTML = `
        <div class="date-picker-card">

            <div class="dp-header">

                <div>
                    <div class="dp-heading">✦ Select Date</div>
                    <div class="dp-subtitle">Plan Your Future</div>
                </div>

                <button class="dp-close" type="button">×</button>

            </div>

            <div class="dp-month-nav">

                <button class="dp-nav-btn dp-prev" type="button">‹</button>

                <div class="dp-month-title"></div>

                <button class="dp-nav-btn dp-next" type="button">›</button>

            </div>

            <div class="dp-weekdays">
                <div>Su</div>
                <div>Mo</div>
                <div>Tu</div>
                <div>We</div>
                <div>Th</div>
                <div>Fr</div>
                <div>Sa</div>
            </div>

            <div class="dp-days"></div>

            <div class="dp-footer">

                <button class="dp-today" type="button">
                    Today
                </button>

                <button class="dp-done" type="button">
                    Confirm Date ✓
                </button>

            </div>

        </div>
    `;

    document.body.appendChild(overlay);

    const monthTitle = overlay.querySelector(".dp-month-title");

    const daysContainer = overlay.querySelector(".dp-days");


    /* DATE TO YYYY-MM-DD */

    function toISO(date) {

        const y = date.getFullYear();

        const m = String(date.getMonth() + 1).padStart(2, "0");

        const d = String(date.getDate()).padStart(2, "0");

        return `${y}-${m}-${d}`;

    }


    /* RENDER CALENDAR */

    function renderPicker() {

        const year = viewDate.getFullYear();

        const month = viewDate.getMonth();

        const firstDay = new Date(year, month, 1).getDay();

        const lastDate = new Date(year, month + 1, 0).getDate();

        monthTitle.textContent = viewDate.toLocaleDateString(
            "en-IN",
            {
                month: "long",
                year: "numeric"
            }
        );

        let html = "";

        for (let i = 0; i < firstDay; i++) {

            html += `
                <button
                    class="dp-day empty"
                    type="button"
                    tabindex="-1">
                </button>
            `;

        }

        for (let day = 1; day <= lastDate; day++) {

            const date = toISO(
                new Date(year, month, day)
            );

            const isSelected = date === selectedDate;

            const isToday = date === toISO(new Date());

            html += `
                <button
                    type="button"
                    class="dp-day
                        ${isSelected ? "selected" : ""}
                        ${isToday ? "today" : ""}"
                    data-date="${date}"
                    aria-pressed="${isSelected}">

                    ${day}

                </button>
            `;

        }

        daysContainer.innerHTML = html;

    }


    /* OPEN CALENDAR */

    function openPicker(input) {

        activeInput = input;

        const current = validDate(input.value)
            ? input.value
            : toISO(new Date());

        selectedDate = current;

        const parts = current.split("-").map(Number);

        viewDate = new Date(
            parts[0],
            parts[1] - 1,
            1
        );

        renderPicker();

        overlay.classList.add("open");

    }


    /* CLOSE CALENDAR */

    function closePicker() {

        overlay.classList.remove("open");

        activeInput = null;

    }


    /* CONFIRM SELECTED DATE */

    function confirmDate() {

        if (!activeInput || !selectedDate) return;

        activeInput.value = selectedDate;

        activeInput.dispatchEvent(
            new Event("change", {
                bubbles: true
            })
        );

        closePicker();

    }


    /* OPEN PICKER FROM INPUT */

    [startInput, endInput].forEach(input => {

        input.addEventListener("click", function(event) {

            event.preventDefault();

            openPicker(this);

        });

        input.addEventListener("keydown", function(event) {

            if (
                event.key === "Enter" ||
                event.key === " "
            ) {

                event.preventDefault();

                openPicker(this);

            }

        });

    });


    /* PREVIOUS MONTH */

    overlay.querySelector(".dp-prev").addEventListener(
        "click",
        function() {

            viewDate.setMonth(viewDate.getMonth() - 1);

            renderPicker();

        }
    );


    /* NEXT MONTH */

    overlay.querySelector(".dp-next").addEventListener(
        "click",
        function() {

            viewDate.setMonth(viewDate.getMonth() + 1);

            renderPicker();

        }
    );


    /* SELECT DATE */

    daysContainer.addEventListener("click", function(event) {

        const button = event.target.closest("[data-date]");

        if (!button) return;

        selectedDate = button.dataset.date;

        renderPicker();

    });


    /* TODAY BUTTON */

    overlay.querySelector(".dp-today").addEventListener(
        "click",
        function() {

            selectedDate = toISO(new Date());

            const parts = selectedDate.split("-").map(Number);

            viewDate = new Date(
                parts[0],
                parts[1] - 1,
                1
            );

            renderPicker();

        }
    );


    /* CONFIRM BUTTON */

    overlay.querySelector(".dp-done").addEventListener(
        "click",
        confirmDate
    );


    /* CLOSE BUTTON */

    overlay.querySelector(".dp-close").addEventListener(
        "click",
        closePicker
    );


    /* CLOSE ON BACKGROUND CLICK */

    overlay.addEventListener("click", function(event) {

        if (event.target === overlay) {

            closePicker();

        }

    });


    /* ESCAPE KEY */

    document.addEventListener("keydown", function(event) {

        if (
            event.key === "Escape" &&
            overlay.classList.contains("open")
        ) {

            closePicker();

        }

    });


    console.log("Premium 3D Calendar initialized!");

})();


/* ==========================================
   START APPLICATION
========================================== */

initializeApp().catch(error => {

    console.error(
        "Application initialization failed:",
        error
    );

});
