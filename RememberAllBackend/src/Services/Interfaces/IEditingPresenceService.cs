using RememberAll.src.DTOs;

namespace RememberAll.src.Services.Interfaces;

public interface IEditingPresenceService
{
    /// <summary>Registers the current user as editing and refreshes their heartbeat.</summary>
    Task<ICollection<EditingUserDto>> EnterEditingAsync(Guid listId);

    /// <summary>Removes the current user's editing entry.</summary>
    Task LeaveEditingAsync(Guid listId);

    /// <summary>Returns everyone currently editing the list, excluding stale entries.</summary>
    Task<ICollection<EditingUserDto>> GetActiveEditorsAsync(Guid listId);
}
