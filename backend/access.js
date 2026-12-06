// Access control for every request about one child.
//
// A valid JWT only proves WHO the user is. This middleware checks, in the
// database and on every request, whether that user may touch THIS child:
//   - child:      the user is that child
//   - parent:     the child is owned by this parent (parent_child_links, from M2)
//   - specialist: a row exists in specialist_links right now
// So an unlinked specialist is rejected immediately, even with a valid token.

// The access rule itself lives in eventService.js and is shared with the
// schedule routes, so tasks and events always agree on who may see a child.
const { canAccessChild } = require("./eventService");

async function getChildRole(db, user, childId) {
  return (await canAccessChild(db, user, childId)) ? user.role : null;
}

// Use after requireAuth, on routes that contain :childId.
// Sets req.childId (number) and req.childRole ('parent' | 'specialist' | 'child').
function authorizeChildAccess(db) {
  return async (req, res, next) => {
    const childId = Number(req.params.childId);
    if (!Number.isInteger(childId) || childId < 1) {
      return res.status(400).json({ error: "Invalid child id" });
    }

    try {
      const role = await getChildRole(db, req.user, childId);
      if (!role) {
        return res
          .status(403)
          .json({ error: "You do not have access to this child" });
      }
      req.childId = childId;
      req.childRole = role;
      next();
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  };
}

module.exports = { authorizeChildAccess, getChildRole };
