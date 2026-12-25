const { sendData } = require("../../shared/responses");
const service = require("./people.service");

async function listPeople(req, res, next) {
  try {
    const result = await service.listPeople({
      organizationId: req.organization.id,
      query: {
        page: req.query.page,
        pageSize: req.query.pageSize,
        search: req.query.search || "",
        status: req.query.status || "active",
        roleFilter: req.query.roleFilter || "",
      },
    });
    sendData(res, result);
  } catch (error) {
    next(error);
  }
}

async function getPerson(req, res, next) {
  try {
    const person = await service.getPerson({
      organizationId: req.organization.id,
      personId: req.params.personId,
    });
    sendData(res, person);
  } catch (error) {
    next(error);
  }
}

async function createPerson(req, res, next) {
  try {
    const created = await service.createPerson({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      data: req.body,
      requestId: req.requestId,
    });
    sendData(res, created, 201);
  } catch (error) {
    next(error);
  }
}

async function updatePerson(req, res, next) {
  try {
    const updated = await service.updatePerson({
      organizationId: req.organization.id,
      personId: req.params.personId,
      actorUserId: req.user.id,
      data: req.body,
      requestId: req.requestId,
    });
    sendData(res, updated);
  } catch (error) {
    next(error);
  }
}

async function addProfileToPerson(req, res, next) {
  try {
    const updated = await service.addProfileToPerson({
      organizationId: req.organization.id,
      personId: req.params.personId,
      actorUserId: req.user.id,
      data: req.body,
      requestId: req.requestId,
    });
    sendData(res, updated, 201);
  } catch (error) {
    next(error);
  }
}

async function listEmployees(req, res, next) {
  try {
    const result = await service.listEmployees({
      organizationId: req.organization.id,
      query: {
        page: req.query.page,
        pageSize: req.query.pageSize,
        search: req.query.search || "",
        status: req.query.status || "active",
        departmentId: req.query.departmentId || "",
      },
    });
    sendData(res, result);
  } catch (error) {
    next(error);
  }
}

async function createEmployee(req, res, next) {
  try {
    const created = await service.createEmployee({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      data: req.body,
      requestId: req.requestId,
    });
    sendData(res, created, 201);
  } catch (error) {
    next(error);
  }
}

async function listRetailCustomers(req, res, next) {
  try {
    const result = await service.listRetailCustomers({
      organizationId: req.organization.id,
      query: {
        page: req.query.page,
        pageSize: req.query.pageSize,
        search: req.query.search || "",
        status: req.query.status || "active",
      },
    });
    sendData(res, result);
  } catch (error) {
    next(error);
  }
}

async function createRetailCustomer(req, res, next) {
  try {
    const created = await service.createRetailCustomer({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      data: req.body,
      requestId: req.requestId,
    });
    sendData(res, created, 201);
  } catch (error) {
    next(error);
  }
}

async function listVendors(req, res, next) {
  try {
    const result = await service.listVendors({
      organizationId: req.organization.id,
      query: {
        page: req.query.page,
        pageSize: req.query.pageSize,
        search: req.query.search || "",
        vendorType: req.query.vendorType || "",
        status: req.query.status || "active",
      },
    });
    sendData(res, result);
  } catch (error) {
    next(error);
  }
}

async function createVendor(req, res, next) {
  try {
    const created = await service.createVendor({
      organizationId: req.organization.id,
      actorUserId: req.user.id,
      data: req.body,
      requestId: req.requestId,
    });
    sendData(res, created, 201);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listPeople,
  getPerson,
  createPerson,
  updatePerson,
  addProfileToPerson,
  listEmployees,
  createEmployee,
  listRetailCustomers,
  createRetailCustomer,
  listVendors,
  createVendor,
};
