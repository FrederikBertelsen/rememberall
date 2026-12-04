using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RememberAll.src.DTOs;
using RememberAll.src.DTOs.Create;
using RememberAll.src.DTOs.Update;
using RememberAll.src.Services.Interfaces;

namespace RememberAll.src.Controllers;

[Authorize]
[Route("api/lists")]
[ApiController]
public class TodoListController(ITodoListService todoListService, IEditingPresenceService editingPresenceService) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<TodoListDto>> CreateTodoList(CreateTodoListDto newTodoListDto)
    {
        var createdTodoListDto = await todoListService.CreateTodoListAsync(newTodoListDto);
        return Ok(createdTodoListDto);
    }

    [HttpPatch]
    public async Task<ActionResult<TodoListDto>> UpdateTodoList(UpdateTodoListDto updateTodoListDto)
    {
        var updatedTodoListDto = await todoListService.UpdateTodoListAsync(updateTodoListDto);
        return Ok(updatedTodoListDto);
    }

    [HttpPost("{listId}/editing")]
    public async Task<ActionResult<ICollection<EditingUserDto>>> EnterEditing(Guid listId)
    {
        var editors = await editingPresenceService.EnterEditingAsync(listId);
        return Ok(editors);
    }

    [HttpGet("{listId}/editing")]
    public async Task<ActionResult<ICollection<EditingUserDto>>> GetActiveEditors(Guid listId)
    {
        var editors = await editingPresenceService.GetActiveEditorsAsync(listId);
        return Ok(editors);
    }

    [HttpDelete("{listId}/editing")]
    public async Task<IActionResult> LeaveEditing(Guid listId)
    {
        await editingPresenceService.LeaveEditingAsync(listId);
        return NoContent();
    }

    [HttpGet("{listId}")]
    public async Task<ActionResult<TodoListDto>> GetTodoListById(Guid listId)
    {
        var todoListDto = await todoListService.GetTodoListByIdAsync(listId);
        return Ok(todoListDto);
    }

    [HttpGet]
    public async Task<ActionResult<ICollection<TodoListDto>>> GetTodoListsByUserId()
    {
        var todoLists = await todoListService.GetTodoListsByUserIdAsync();
        return Ok(todoLists);
    }

    [HttpGet("{listId}/refresh")]
    public async Task<ActionResult<TodoListDto>> RefreshTodoList(Guid listId, [FromQuery] DateTime currentUpdatedAt)
    {
        var refreshedTodoListDto = await todoListService.RefreshTodoListAsync(listId, currentUpdatedAt);

        if (refreshedTodoListDto == null)
            return NoContent();

        return Ok(refreshedTodoListDto);
    }

    [HttpDelete("{listId}")]
    public async Task<IActionResult> DeleteTodoList(Guid listId)
    {
        await todoListService.DeleteTodoListAsync(listId);
        return NoContent();
    }
}