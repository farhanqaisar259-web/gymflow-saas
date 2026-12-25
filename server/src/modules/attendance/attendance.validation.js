const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");
const { validDate, today, addDays } = require("../subscriptions/subscription-dates");

function uuid(value, key) {
  const id = positiveInteger(value);
  if (!id) throw new ValidationError({ [key]: [`${key} must be a valid ID.`] });
  return id;
}

function pagination(query, defaultSize = 20) {
  const fields = {};
  const pageText = String(query.page ?? "1");
  const rawPageSize = query.pageSize ?? query.page_size ?? defaultSize;
  const pageSizeText = String(rawPageSize);
  const page = /^[1-9]\d*$/.test(pageText) ? Number(pageText) : 0;
  const pageSize = /^[1-9]\d*$/.test(pageSizeText) ? Number(pageSizeText) : 0;
  if (!Number.isSafeInteger(page) || page > 1000000 || page < 1) {
    fields.page = ["Page must be between 1 and 1,000,000."];
  }
  if (!Number.isSafeInteger(pageSize) || pageSize > 100 || pageSize < 1) {
    fields.pageSize = ["Page size must be between 1 and 100."];
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { page, pageSize };
}

function searchText(value) {
  const search = typeof value === "string" ? value.trim() : "";
  if (search.length > 100) throw new ValidationError({ search: ["Search must be 100 characters or fewer."] });
  return search;
}

function validateSearch(req) {
  return { query: { ...pagination(req.query), search: searchText(req.query.search) } };
}

function validateReport(req) {
  const startDate = req.query.start_date ?? addDays(today(), -30);
  const endDate = req.query.end_date ?? today();
  const fields = {};
  if (!validDate(startDate)) fields.start_date = ["Enter a valid start date from 1900 onward."];
  if (!validDate(endDate)) fields.end_date = ["Enter a valid end date from 1900 onward."];
  if (validDate(startDate) && validDate(endDate) && startDate > endDate) {
    fields.start_date = ["Start date must be on or before end date."];
    fields.end_date = ["End date must be on or after start date."];
  }
  if (validDate(startDate) && validDate(endDate) && startDate <= endDate) {
    const start = Date.parse(`${startDate}T00:00:00.000Z`);
    const end = Date.parse(`${endDate}T00:00:00.000Z`);
    if ((end - start) / 86400000 + 1 > 366) {
      fields.end_date = ["Attendance reports support a maximum range of 366 calendar days."];
    }
  }
  const sort = req.query.sort ?? "checked_in_at";
  const order = req.query.order ?? "desc";
  if (!["checked_in_at", "member_number", "member_name", "business_date"].includes(sort)) {
    fields.sort = ["Unsupported sort field."];
  }
  if (!["asc", "desc"].includes(order)) fields.order = ["Order must be asc or desc."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return {
    query: {
      ...pagination(req.query),
      start_date: startDate,
      end_date: endDate,
      search: searchText(req.query.search ?? req.query.member ?? ""),
      sort,
      order,
    },
  };
}

function reportFilters(req) {
  const startDate = req.query.start_date ?? addDays(today(), -30);
  const endDate = req.query.end_date ?? today();
  const fields = {};
  if (!validDate(startDate)) fields.start_date = ["Enter a valid start date from 1900 onward."];
  if (!validDate(endDate)) fields.end_date = ["Enter a valid end date from 1900 onward."];
  if (validDate(startDate) && validDate(endDate)) {
    if (startDate > endDate) {
      fields.start_date = ["Start date must be on or before end date."];
      fields.end_date = ["End date must be on or after start date."];
    } else {
      const start = Date.parse(`${startDate}T00:00:00.000Z`);
      const end = Date.parse(`${endDate}T00:00:00.000Z`);
      if ((end - start) / 86400000 + 1 > 366) {
        fields.end_date = ["Analytics and exports support a maximum range of 366 calendar days."];
      }
    }
  }
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { start_date: startDate, end_date: endDate,
    search: searchText(req.query.search ?? req.query.member ?? "") };
}

function validateAnalytics(req) {
  return { query: reportFilters(req) };
}

function validateExport(req) {
  return { query: reportFilters(req) };
}

function validateList(req) {
  const date = req.query.date ?? today();
  const sort = req.query.sort ?? "checked_in_at";
  const order = req.query.order ?? "desc";
  const fields = {};
  if (!validDate(date)) fields.date = ["Enter a valid business date from 1900 onward."];
  if (!["checked_in_at", "name", "member_number"].includes(sort)) {
    fields.sort = ["Unsupported sort field."];
  }
  if (!["asc", "desc"].includes(order)) fields.order = ["Order must be asc or desc."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { query: { ...pagination(req.query), date, sort, order,
    search: searchText(req.query.search) } };
}

function validateMember(req) {
  return { params: { memberId: uuid(req.params.memberId, "memberId") } };
}

function validateHistory(req) {
  return { params: { memberId: uuid(req.params.memberId, "memberId") },
    query: pagination(req.query, 5) };
}

function validateRecord(req) {
  return { params: { checkInId: uuid(req.params.checkInId, "checkInId") } };
}

function validateCheckIn(req) {
  return { body: { memberId: uuid(req.body?.memberId, "memberId") } };
}

module.exports = { validateSearch, validateReport, validateAnalytics, validateExport,
  validateList, validateMember, validateHistory, validateRecord, validateCheckIn };
